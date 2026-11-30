import type { Context } from 'hono';
import { eq } from 'drizzle-orm';
import { sessions, users } from '@amigurumi/database';
import type { AppEnv, UserPrincipal } from '../env.ts';
import { forbidden, unauthenticated } from '../utils/errors.ts';
import { verifyAccessToken } from './crypto.ts';

/**
 * Resolves the reader from `Authorization: Bearer <access JWT>`.
 * The identity always comes from the verified token + a live session row, never from a request field.
 * A revoked session or deleted user fails immediately even though the JWT itself has not expired.
 */
export async function authenticateUser(c: Context<AppEnv>): Promise<UserPrincipal> {
  const header = c.req.header('authorization');
  const match = header ? /^Bearer\s+(\S+)$/i.exec(header) : null;
  if (!match?.[1]) throw unauthenticated();

  const { config, db } = c.var;
  const claims = await verifyAccessToken(match[1], config.jwtSigningKey, {
    iss: config.jwtIssuer,
    aud: config.jwtAudience,
  });
  if (!claims) throw unauthenticated();

  const [row] = await db
    .select({ expiresAt: sessions.expiresAt, userId: sessions.userId, status: users.status })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(eq(sessions.id, claims.sid))
    .limit(1);

  if (!row || row.userId !== claims.sub || row.expiresAt.getTime() <= Date.now())
    throw unauthenticated();
  if (row.status !== 'active') throw forbidden('This account is not active');
  return { kind: 'user', userId: row.userId, sessionId: claims.sid };
}
