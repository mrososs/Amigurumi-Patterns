import { sql } from 'drizzle-orm';
import type { Hono } from 'hono';
import type { ApiError } from '@amigurumi/contracts';
import type { AppEnv } from '../env.ts';
import { BA_BASE_PATH } from '../services/auth.ts';
import { notFound } from '../utils/errors.ts';

/**
 * Routes that are not part of the contract table: operational probes only.
 * (Image-byte operations live in raw.ts; email verification is the contract's `verifyEmail`.)
 */
export function mountExtras(app: Hono<AppEnv>): void {
  // Probes. They reveal nothing about configuration, versions or data.
  app.get('/health', (c) => {
    c.header('Cache-Control', 'no-store');
    return c.json({ status: 'ok' });
  });

  app.get('/ready', async (c) => {
    c.header('Cache-Control', 'no-store');
    try {
      await c.var.db.run(sql`select 1`);
      return c.json({ status: 'ready', checks: { database: 'ok' } });
    } catch {
      const body: ApiError = {
        error: {
          code: 'unavailable',
          message: 'Dependency check failed',
          requestId: c.var.requestId,
        },
      };
      return c.json(body, 503);
    }
  });

  // Better Auth is only ever called server-side through its API object. Its HTTP surface is not exposed at all.
  app.all(`${BA_BASE_PATH}/*`, () => {
    throw notFound('Route');
  });
}
