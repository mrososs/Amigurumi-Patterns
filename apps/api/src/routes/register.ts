import type { Context, Hono } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import type { ZodError, z } from 'zod';
import {
  routes,
  type JsonOperationId,
  type OperationId,
  type RouteDef,
} from '@amigurumi/contracts';
import type { AppEnv } from '../env.ts';
import { authenticateAdmin, assertAdminCsrf } from '../security/admin-session.ts';
import { applyRouteLimit } from '../security/rate-limit.ts';
import { authenticateUser } from '../security/user-session.ts';
import { ApiException, validationFailed, type ErrorDetail } from '../utils/errors.ts';
import type { Ctx, Handler, HandlerMap } from './define.ts';

export function zodDetails(error: ZodError): ErrorDetail[] {
  return error.issues.slice(0, 20).map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
}

function parseWith<T extends z.ZodType>(
  schema: T | undefined,
  value: unknown,
  where: string,
): z.output<T> | undefined {
  if (!schema) return undefined;
  const result = schema.safeParse(value);
  if (!result.success) throw validationFailed(`Invalid ${where}`, zodDetails(result.error));
  return result.data;
}

async function readJson(c: Context<AppEnv>): Promise<unknown> {
  const type = c.req.header('content-type') ?? '';
  if (!type.toLowerCase().startsWith('application/json')) {
    throw new ApiException('unsupported_media_type', 'Content-Type must be application/json');
  }
  try {
    return await c.req.json();
  } catch {
    throw validationFailed('Request body is not valid JSON');
  }
}

function successStatus(route: RouteDef): number {
  const found = [200, 201, 202].find((s) => s in route.responses);
  if (!found) throw new Error(`${route.operationId} declares no success response`);
  return found;
}

/**
 * Wires every operation in the contract's route table to its handler.
 * For each request: rate limit → authenticate/authorize → CSRF (admin) → validate params/query/body with the contract's
 * Zod schemas → handler → (local/tests) validate the response against the contract.
 * Unimplemented operations answer 501 so frontends see a clean, typed failure.
 */
export function registerRoutes(app: Hono<AppEnv>, handlers: HandlerMap): void {
  for (const route of routes as readonly RouteDef[]) {
    if (route.raw) continue; // image-byte operations are mounted by modules/raw.ts
    const handler = handlers[route.operationId as JsonOperationId] as
      Handler<OperationId> | undefined;
    const path = `/api/v1${route.path.replace(/\{(\w+)\}/g, ':$1')}`;
    const status = successStatus(route);

    app.on(route.method.toUpperCase(), path, async (c) => {
      c.header('Cache-Control', 'no-store');

      await applyRouteLimit(c, route.operationId);

      let user: Ctx<OperationId>['user'];
      let admin: Ctx<OperationId>['admin'];
      if (route.auth.kind === 'user') {
        user = await authenticateUser(c);
        c.set('principal', user);
      } else if (route.auth.kind === 'admin') {
        admin = await authenticateAdmin(c, route.auth.roles); // 401/403 first: no cookie means nothing to forge
        if (route.method !== 'get') assertAdminCsrf(c);
        c.set('principal', admin);
      } else if (route.operationId === 'adminLogin') {
        assertAdminCsrf(c);
      }
      // Public routes may personalise for a signed-in reader (e.g. PatternDetail.favorited). A missing or invalid
      // token simply means "anonymous": it never turns a public read into an error.
      if (route.auth.kind === 'public' && c.req.header('authorization')) {
        try {
          user = await authenticateUser(c);
          c.set('principal', user);
        } catch {
          user = undefined;
        }
      }

      if (!handler)
        throw new ApiException('unavailable', `${route.operationId} is not implemented yet`);

      const params = parseWith(route.params, c.req.param(), 'path parameters');
      const query = parseWith(route.query, c.req.query(), 'query parameters');
      const body = route.body
        ? parseWith(route.body, await readJson(c), 'request body')
        : undefined;

      const ctx = {
        c,
        db: c.var.db,
        config: c.var.config,
        requestId: c.var.requestId,
        params,
        query,
        body,
        user,
        admin,
      } as Ctx<OperationId>;

      const result = await handler(ctx);
      const finalStatus = c.get('successStatus') ?? status;

      if (c.var.config.validateResponses) {
        const schema = route.responses[finalStatus];
        const check = schema?.safeParse(result);
        if (check && !check.success) {
          console.error(
            JSON.stringify({
              level: 'error',
              msg: 'response_contract_violation',
              operationId: route.operationId,
              requestId: c.var.requestId,
              issues: zodDetails(check.error),
            }),
          );
          throw new ApiException(
            'internal_error',
            `Response for ${route.operationId} violates the contract`,
          );
        }
      }
      return c.json(result as object, finalStatus as ContentfulStatusCode);
    });
  }
}
