import { getCookie } from 'hono/cookie';
import type { Context } from 'hono';
import { and, eq } from 'drizzle-orm';
import { adminSessions, adminUsers } from '@amigurumi/database';
import type { AdminPrincipal, AppEnv } from '../env.ts';
import { forbidden, unauthenticated } from '../utils/errors.ts';
import { hmacHex } from './crypto.ts';

export const ADMIN_COOKIE = '__Host-amg_admin';
export const ADMIN_IDLE_MS = 8 * 60 * 60 * 1000;
export const ADMIN_ABSOLUTE_MS = 7 * 24 * 60 * 60 * 1000;
const TOUCH_AFTER_MS = 5 * 60 * 1000;

export function adminSessionId(pepper: string, cookieValue: string): Promise<string> {
  return hmacHex(pepper, cookieValue);
}

/**
 * Resolves the admin from the opaque cookie. The role is read from the database on every request,
 * so demoting or disabling an administrator takes effect immediately.
 */
export async function authenticateAdmin(
  c: Context<AppEnv>,
  roles: readonly AdminPrincipal['role'][],
): Promise<AdminPrincipal> {
  const cookie = getCookie(c, ADMIN_COOKIE);
  if (!cookie) throw unauthenticated();
  const sessionId = await adminSessionId(c.var.config.adminSessionPepper, cookie);
  const [row] = await c.var.db
    .select({
      sessionId: adminSessions.id,
      adminId: adminUsers.id,
      role: adminUsers.role,
      adminStatus: adminUsers.status,
      lastUsedAt: adminSessions.lastUsedAt,
      expiresAt: adminSessions.expiresAt,
      revokedAt: adminSessions.revokedAt,
    })
    .from(adminSessions)
    .innerJoin(adminUsers, eq(adminUsers.id, adminSessions.adminId))
    .where(and(eq(adminSessions.id, sessionId)))
    .limit(1);

  const now = Date.now();
  if (
    !row ||
    row.revokedAt !== null ||
    Date.parse(row.expiresAt) <= now ||
    now - Date.parse(row.lastUsedAt) > ADMIN_IDLE_MS
  ) {
    throw unauthenticated();
  }
  if (row.adminStatus !== 'active') throw unauthenticated();
  if (!roles.includes(row.role)) throw forbidden('Your role cannot perform this action');

  if (now - Date.parse(row.lastUsedAt) > TOUCH_AFTER_MS) {
    await c.var.db
      .update(adminSessions)
      .set({ lastUsedAt: new Date(now).toISOString() })
      .where(eq(adminSessions.id, sessionId));
  }
  return { kind: 'admin', adminId: row.adminId, role: row.role, sessionId };
}

/**
 * CSRF defence for cookie-authenticated requests (docs/integration/AUTH-FLOW.md):
 * SameSite=Strict (cookie), required custom header, and an Origin allow-list when the browser sends one.
 */
export function assertAdminCsrf(c: Context<AppEnv>): void {
  if (c.req.header('x-amigurumi-client') !== 'admin') {
    throw forbidden('Missing X-Amigurumi-Client header');
  }
  const origin = c.req.header('origin');
  if (origin !== undefined && !c.var.config.allowedOrigins.includes(origin)) {
    throw forbidden('Origin not allowed');
  }
}
