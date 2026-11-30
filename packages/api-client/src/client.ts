import type { z } from 'zod';
import { routes, type AuthTokens, type OperationId, type RouteDef } from '@amigurumi/contracts';
import { ApiClientError, errorFromResponse, isApiClientError } from './errors.ts';
import { createMemoryTokenStore, type TokenStore } from './tokens.ts';
import type { ApiRequest, CallInput, CallOutput, InputArgs, RouteOf, Transport } from './types.ts';

const ROUTES = new Map<string, RouteDef>(
  (routes as readonly RouteDef[]).map((r) => [r.operationId, r]),
);

export function getRoute<Id extends OperationId>(id: Id): RouteOf<Id> {
  const route = ROUTES.get(id);
  if (!route) throw new Error(`Unknown operation ${id}`);
  return route as unknown as RouteOf<Id>;
}

export interface ApiClientOptions {
  transport: Transport;
  tokens?: TokenStore;
  /** Parse every 2xx body with its contract schema. On in development and tests, off in production builds. */
  validateResponses?: boolean;
  /** Called when a refresh fails: the app should route to sign-in. */
  onSessionLost?: () => void;
}

export interface ApiClient {
  call<Id extends OperationId>(id: Id, ...args: InputArgs<Id>): Promise<CallOutput<Id>>;
  readonly tokens: TokenStore;
}

function substitute(template: string, params: Record<string, string>): string {
  return template.replace(/\{(\w+)\}/g, (_, name: string) =>
    encodeURIComponent(params[name] ?? ''),
  );
}

function issuesOf(error: z.ZodError) {
  return error.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
}

const AUTH_ISSUING: ReadonlySet<OperationId> = new Set(['register', 'login']);

export function createApiClient(options: ApiClientOptions): ApiClient {
  const tokens = options.tokens ?? createMemoryTokenStore();
  let refreshing: Promise<AuthTokens | null> | null = null;

  async function send(
    id: OperationId,
    route: RouteDef,
    input: { params?: unknown; query?: unknown; body?: unknown },
  ) {
    const params = (route.params ? route.params.parse(input.params ?? {}) : {}) as Record<
      string,
      string
    >;
    const query: Record<string, unknown> = route.query ? route.query.parse(input.query ?? {}) : {};

    let body: unknown;
    if (route.body) {
      const parsed = route.body.safeParse(input.body);
      if (!parsed.success) {
        throw new ApiClientError({
          code: 'validation_failed',
          status: 400,
          details: issuesOf(parsed.error),
        });
      }
      body = parsed.data;
    }

    const request: ApiRequest = {
      operationId: id,
      method: route.method,
      path: substitute(route.path, params),
      params,
      query,
      body,
      accessToken: route.auth.kind === 'user' ? (tokens.get()?.accessToken ?? null) : null,
      kind: route.auth.kind,
    };
    return options.transport(request);
  }

  /** One refresh at a time: parallel 401s share a single rotation (avoids a false reuse alarm). */
  function refresh(): Promise<AuthTokens | null> {
    refreshing ??= (async () => {
      const current = tokens.get();
      if (!current) return null;
      try {
        const route = getRoute('refresh');
        const res = await send('refresh', route, {
          body: { refreshToken: current.refreshToken },
        });
        if (res.status !== 200) throw errorFromResponse(res.status, res.body);
        const next = (route as unknown as RouteDef).responses[200] as z.ZodType<AuthTokens>;
        const parsed = next.parse(res.body);
        tokens.set(parsed);
        return parsed;
      } catch {
        tokens.set(null);
        options.onSessionLost?.();
        return null;
      } finally {
        refreshing = null;
      }
    })();
    return refreshing;
  }

  async function call<Id extends OperationId>(
    id: Id,
    ...args: InputArgs<Id>
  ): Promise<CallOutput<Id>> {
    const route = getRoute(id) as unknown as RouteDef;
    const input = (args[0] ?? {}) as CallInput<Id>;

    let res = await send(id, route, input);
    if (res.status === 401 && route.auth.kind === 'user' && tokens.get()) {
      const renewed = await refresh();
      if (renewed) res = await send(id, route, input);
    }

    if (res.status < 200 || res.status >= 300) throw errorFromResponse(res.status, res.body);

    // Sign-in style responses carry the token pair; keep it for subsequent calls.
    if (AUTH_ISSUING.has(id)) {
      const issued = (res.body as { tokens?: AuthTokens } | null)?.tokens;
      if (issued) tokens.set(issued);
    }
    if (id === 'refresh') tokens.set(res.body as AuthTokens);
    if (id === 'logout' || id === 'deleteMe') tokens.set(null);

    const schema =
      route.responses[res.status] ?? route.responses[200] ?? route.responses[201] ?? null;
    if (options.validateResponses && schema) {
      const parsed = schema.safeParse(res.body);
      if (!parsed.success) {
        throw new ApiClientError({
          code: 'internal_error',
          status: res.status,
          message: `Response for ${id} does not match its contract`,
          details: issuesOf(parsed.error),
        });
      }
      return parsed.data as CallOutput<Id>;
    }
    return res.body as CallOutput<Id>;
  }

  return { call, tokens };
}

export { isApiClientError };
