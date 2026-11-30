import { sql } from 'drizzle-orm';
import type { Context } from 'hono';
import { rateLimits } from '@amigurumi/database';
import type { AppEnv } from '../env.ts';
import { ApiException } from '../utils/errors.ts';

/** Fixed-window limiter stored in D1 (KV is not provisioned by default). Only sensitive routes use it, to keep D1 writes low. */
export async function enforceLimit(
  c: Context<AppEnv>,
  key: string,
  limit: number,
  windowSec: number,
): Promise<void> {
  const now = Math.floor(Date.now() / 1000);
  const windowStart = now - (now % windowSec);
  const [row] = await c.var.db
    .insert(rateLimits)
    .values({ key, windowStart, count: 1 })
    .onConflictDoUpdate({
      target: [rateLimits.key, rateLimits.windowStart],
      set: { count: sql`${rateLimits.count} + 1` },
    })
    .returning({ count: rateLimits.count });
  if ((row?.count ?? 1) > limit) {
    throw new ApiException('rate_limited', 'Too many requests. Try again later.', {
      headers: { 'Retry-After': String(windowStart + windowSec - now) },
    });
  }
}

export function clientIp(c: Context<AppEnv>): string {
  return c.req.header('cf-connecting-ip') ?? 'unknown';
}

/** Per-operation IP limits: [requests, window seconds]. Anything not listed relies on Cloudflare's edge protections. */
export const ROUTE_LIMITS: Record<string, readonly [number, number]> = {
  register: [5, 3600],
  login: [10, 900],
  refresh: [60, 3600],
  forgotPassword: [3, 3600],
  resetPassword: [10, 3600],
  adminLogin: [5, 900],
  ingestAnalytics: [120, 60],
  adminCreateMediaUpload: [60, 3600],
};
