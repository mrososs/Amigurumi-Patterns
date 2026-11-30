import type { AuthTokens } from '@amigurumi/contracts';
import type { MockDb, StoredSession } from '../db.ts';

const ACCESS_TTL_MS = 15 * 60 * 1000;
const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export function createSession(
  db: MockDb,
  now: Date,
  userId: string,
  deviceLabel: string | null,
): StoredSession {
  const session: StoredSession = {
    id: db.nextId(),
    userId,
    familyId: db.nextId(),
    deviceLabel,
    createdAt: now.toISOString(),
    lastUsedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + REFRESH_TTL_MS).toISOString(),
    revokedAt: null,
  };
  db.sessions.set(session.id, session);
  return session;
}

/** Fake token pair: access `mock.<userId>.<n>`, refresh `mock.<userId>.r<n>`. Held in memory only. */
export function issueTokens(db: MockDb, now: Date, session: StoredSession): AuthTokens {
  const accessExpires = now.getTime() + ACCESS_TTL_MS;
  const refreshExpires = now.getTime() + REFRESH_TTL_MS;
  const accessToken = `mock.${session.userId}.${db.nextToken()}`;
  const refreshToken = `mock.${session.userId}.r${db.nextToken()}`;
  db.accessTokens.set(accessToken, {
    sessionId: session.id,
    userId: session.userId,
    expiresAt: accessExpires,
  });
  db.refreshTokens.set(refreshToken, {
    sessionId: session.id,
    userId: session.userId,
    familyId: session.familyId,
    used: false,
    expiresAt: refreshExpires,
  });
  return {
    accessToken,
    accessTokenExpiresAt: new Date(accessExpires).toISOString(),
    refreshToken,
    refreshTokenExpiresAt: new Date(refreshExpires).toISOString(),
  };
}

export function revokeSession(db: MockDb, sessionId: string, now: Date): void {
  const session = db.sessions.get(sessionId);
  if (session && session.revokedAt === null) session.revokedAt = now.toISOString();
}

/** Revokes every session of a user (password reset, account deletion). */
export function revokeAllSessions(db: MockDb, userId: string, now: Date): void {
  for (const session of db.sessions.values()) {
    if (session.userId === userId) revokeSession(db, session.id, now);
  }
}

/** Mark the whole refresh-token family dead, as the real API does when a used token is replayed. */
export function revokeFamily(db: MockDb, familyId: string, now: Date): void {
  for (const session of db.sessions.values()) {
    if (session.familyId === familyId) revokeSession(db, session.id, now);
  }
}

export type AccessCheck = { ok: true; userId: string; sessionId: string } | { ok: false };

/** Validates a bearer token: known, unexpired, session not revoked. */
export function checkAccessToken(db: MockDb, token: string | null, now: Date): AccessCheck {
  if (!token) return { ok: false };
  const entry = db.accessTokens.get(token);
  if (!entry || entry.expiresAt <= now.getTime()) return { ok: false };
  const session = db.sessions.get(entry.sessionId);
  if (!session || session.revokedAt !== null) return { ok: false };
  return { ok: true, userId: entry.userId, sessionId: entry.sessionId };
}

/** Test hook: make every issued access token expire immediately so the client refresh path runs. */
export function expireAccessTokens(db: MockDb): void {
  for (const entry of db.accessTokens.values()) entry.expiresAt = 0;
}
