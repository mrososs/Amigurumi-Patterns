/**
 * Generates docs/integration/openapi.yaml from the route table and the registered Zod schemas.
 *   pnpm contracts:generate   write the file
 *   pnpm contracts:check      fail (exit 1) when the committed file is stale (used in CI)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { stringify } from 'yaml';
import { z } from 'zod';
import { ERROR_STATUS, routes, schemaRegistry, type RouteDef } from '../src/index.ts';

type Json = Record<string, unknown>;

const OUTPUT = resolve(import.meta.dirname, '../../../docs/integration/openapi.yaml');
const REF_PREFIX = '#/components/schemas/';
const JSON_OPTS = { target: 'draft-2020-12', unrepresentable: 'any' } as const;

const HEADER = `# GENERATED FILE: do not edit by hand.
# Source of truth: packages/contracts/src (Zod schemas + routes.ts).
# Regenerate with \`pnpm contracts:generate\`; CI fails when this file is stale.
`;

const STATUS_TEXT: Record<number, string> = {
  200: 'OK',
  201: 'Created',
  202: 'Accepted',
  400: 'Validation failed',
  401: 'Not authenticated',
  403: 'Forbidden',
  404: 'Not found',
  409: 'Conflict',
  413: 'Payload too large',
  415: 'Unsupported media type',
  422: 'Unprocessable content',
  429: 'Rate limited',
};

/** Drop generator noise ($schema, $id) and the very long UUID regex (format: uuid is enough). */
function tidy(node: unknown): void {
  if (Array.isArray(node)) {
    node.forEach(tidy);
    return;
  }
  if (typeof node !== 'object' || node === null) return;
  const obj = node as Json;
  delete obj['$schema'];
  delete obj['$id'];
  if (obj.format === 'uuid') delete obj.pattern;
  Object.values(obj).forEach(tidy);
}

function ref(schema: z.ZodType): Json {
  const meta = schemaRegistry.get(schema);
  if (!meta) throw new Error('Route schemas must be registered with named()');
  return { $ref: `${REF_PREFIX}${meta.id}` };
}

function inline(schema: z.ZodType): Json {
  const out = z.toJSONSchema(schema, { ...JSON_OPTS, io: 'input' }) as Json;
  tidy(out);
  return out;
}

function parameters(route: RouteDef): Json[] {
  const list: Json[] = [];
  const add = (where: 'path' | 'query', object: z.ZodObject | undefined) => {
    if (!object) return;
    for (const [name, field] of Object.entries(object.shape)) {
      const optional = (field as z.ZodType)._zod.optin === 'optional';
      list.push({
        name,
        in: where,
        required: where === 'path' ? true : !optional,
        schema: inline(field as z.ZodType),
      });
    }
  };
  add('path', route.params);
  add('query', route.query);
  return list;
}

function security(route: RouteDef): Json[] {
  switch (route.auth.kind) {
    case 'public':
      return [];
    case 'user':
      return [{ bearerAuth: [] }];
    case 'admin':
      return [{ adminCookie: [] }];
  }
}

function operation(route: RouteDef): Json {
  const responses: Record<string, Json> = {};
  for (const [status, schema] of Object.entries(route.responses)) {
    const text = STATUS_TEXT[Number(status)] ?? 'Response';
    responses[status] = schema
      ? { description: text, content: { 'application/json': { schema: ref(schema) } } }
      : { description: text };
  }
  if (route.raw?.response) {
    const ok = Object.keys(route.responses).find((k) => k.startsWith('2'));
    if (ok) {
      responses[ok] = {
        description: route.raw.response.description,
        content: Object.fromEntries(
          route.raw.response.contentTypes.map((t) => [
            t,
            { schema: { type: 'string', format: 'binary' } },
          ]),
        ),
      };
    }
  }
  const defaults: number[] = [400, 429];
  if (route.auth.kind !== 'public') defaults.push(401, 403);
  for (const status of defaults) {
    responses[String(status)] ??= {
      description: STATUS_TEXT[status] ?? 'Error',
      content: { 'application/json': { schema: { $ref: `${REF_PREFIX}ApiError` } } },
    };
  }

  const params = parameters(route);
  return {
    operationId: route.operationId,
    tags: [route.tag],
    summary: route.summary,
    ...(route.auth.kind === 'admin' ? { 'x-roles': [...route.auth.roles] } : {}),
    security: security(route),
    ...(params.length ? { parameters: params } : {}),
    ...(route.raw?.request
      ? {
          requestBody: {
            required: true,
            description: route.raw.request.description,
            content: Object.fromEntries(
              route.raw.request.contentTypes.map((t) => [
                t,
                { schema: { type: 'string', format: 'binary' } },
              ]),
            ),
          },
        }
      : {}),
    ...(route.body
      ? {
          requestBody: {
            required: true,
            content: { 'application/json': { schema: ref(route.body) } },
          },
        }
      : {}),
    responses,
  };
}

export function buildDocument(): Json {
  const { schemas } = z.toJSONSchema(schemaRegistry, {
    ...JSON_OPTS,
    uri: (id: string) => `${REF_PREFIX}${id}`,
  }) as { schemas: Record<string, Json> };
  for (const schema of Object.values(schemas)) tidy(schema);

  const paths: Record<string, Record<string, Json>> = {};
  for (const route of routes as readonly RouteDef[]) {
    (paths[route.path] ??= {})[route.method] = operation(route);
  }

  return {
    openapi: '3.1.0',
    info: {
      title: 'Amigurumi Platform API',
      version: '0.1.0',
      description:
        'Contract shared by the mobile app, the admin dashboard and the Cloudflare Workers API. ' +
        'Errors always use the ApiError shape. Lists use offset pagination. ' +
        `Error status mapping: ${Object.entries(ERROR_STATUS)
          .map(([code, status]) => `${code}=${status}`)
          .join(', ')}.`,
    },
    servers: [{ url: 'http://localhost:8787/api/v1', description: 'Local Worker (wrangler dev)' }],
    tags: [...new Set((routes as readonly RouteDef[]).map((r) => r.tag))].map((name) => ({ name })),
    paths,
    components: {
      securitySchemes: {
        bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
        adminCookie: { type: 'apiKey', in: 'cookie', name: '__Host-amg_admin' },
      },
      schemas,
    },
  };
}

const text = HEADER + stringify(buildDocument(), { lineWidth: 0 });

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUTPUT, 'utf8').replace(/\r\n/g, '\n');
  } catch {
    // missing file counts as stale
  }
  if (current !== text) {
    console.error(
      'docs/integration/openapi.yaml is stale. Run `pnpm contracts:generate` and commit.',
    );
    process.exit(1);
  }
  console.log('openapi.yaml is up to date.');
} else {
  writeFileSync(OUTPUT, text, 'utf8');
  console.log(`Wrote ${OUTPUT}`);
}
