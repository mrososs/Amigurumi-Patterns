import { z } from 'zod';

/**
 * Where the frontends send API calls.
 *  - `mock`     in-browser adapter implementing the shared contracts (default; needs no backend)
 *  - `local`    a locally running Worker (`wrangler dev`, port 8787)
 *  - `staging`  the Cloudflare staging Worker
 */
export const ApiModeSchema = z.enum(['mock', 'local', 'staging']);
export type ApiMode = z.infer<typeof ApiModeSchema>;

/** Validated once at start-up by both frontends. All other code reads the parsed object, never `import.meta.env`. */
export const ClientEnvSchema = z
  .strictObject({
    apiMode: ApiModeSchema,
    apiBaseUrl: z.url().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.apiMode !== 'mock' && !env.apiBaseUrl) {
      ctx.addIssue({
        code: 'custom',
        path: ['apiBaseUrl'],
        message: 'VITE_API_BASE_URL is required unless VITE_API_MODE=mock',
      });
    }
  });
export type ClientEnv = z.infer<typeof ClientEnvSchema>;

export const API_BASE_PATH = '/api/v1';

export const DEFAULT_LOCAL_API_URL = 'http://localhost:8787';

export function parseClientEnv(raw: {
  VITE_API_MODE?: string | undefined;
  VITE_API_BASE_URL?: string | undefined;
}): ClientEnv {
  const base = raw.VITE_API_BASE_URL?.trim();
  return ClientEnvSchema.parse({
    apiMode: raw.VITE_API_MODE?.trim() || 'mock',
    ...(base ? { apiBaseUrl: base } : {}),
  });
}
