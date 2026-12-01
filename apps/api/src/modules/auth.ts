import { APIError } from 'better-auth';
import { and, eq, isNull } from 'drizzle-orm';
import { refreshTokens, sessions, users } from '@amigurumi/database';
import type { AuthTokens } from '@amigurumi/contracts';
import { enforceLimit } from '../security/rate-limit.ts';
import { sha256Hex } from '../security/crypto.ts';
import {
  createAuth,
  issueTokens,
  REFRESH_TTL_MS,
  sessionIdForToken,
  toUser,
} from '../services/auth.ts';
import {
  ApiException,
  conflict,
  forbidden,
  notFound,
  unauthenticated,
  validationFailed,
} from '../utils/errors.ts';
import { nowIso } from '../utils/ids.ts';
import { removeAvatar } from '../services/avatar.ts';

/** A refresh token reused within this window is a concurrent request, not a replay attack. */
export const REFRESH_GRACE_MS = 5000;
import { requireUser, type HandlerMap } from '../routes/define.ts';

/** Translates Better Auth failures into the contract's error codes without leaking internals. */
function mapAuthError(error: unknown): never {
  if (error instanceof APIError) {
    const raw = (error.body as { code?: unknown } | undefined)?.code;
    const code = typeof raw === 'string' ? raw : '';
    if (code.includes('USER_ALREADY_EXISTS') || code.includes('ALREADY_EXISTS')) {
      throw conflict('An account with this email already exists');
    }
    if (
      error.statusCode === 401 ||
      code.includes('INVALID_EMAIL_OR_PASSWORD') ||
      code.includes('INVALID_PASSWORD')
    ) {
      throw unauthenticated('Invalid email or password');
    }
    if (code.includes('INVALID_TOKEN') || code.includes('TOKEN')) {
      throw validationFailed('The reset link is invalid or has expired');
    }
    if (error.statusCode >= 400 && error.statusCode < 500)
      throw validationFailed('The request was rejected');
  }
  throw error;
}

async function finishSignIn(
  c: Parameters<typeof issueTokens>[0],
  token: string | null | undefined,
  deviceLabel: string | undefined,
) {
  if (!token) throw unauthenticated('Invalid email or password');
  const sessionId = await sessionIdForToken(c, token);
  if (!sessionId) throw unauthenticated('Invalid email or password');
  const { db } = c.var;
  const [session] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
  if (!session) throw unauthenticated('Invalid email or password');
  const [user] = await db.select().from(users).where(eq(users.id, session.userId)).limit(1);
  if (!user) throw unauthenticated('Invalid email or password');
  if (user.status !== 'active') {
    await db.delete(sessions).where(eq(sessions.id, sessionId));
    throw forbidden('This account is not active');
  }
  if (deviceLabel) {
    await db
      .update(sessions)
      .set({ userAgent: deviceLabel.slice(0, 120) })
      .where(eq(sessions.id, sessionId));
  }
  return { user: toUser(user), tokens: await issueTokens(c, user.id, sessionId) };
}

export const authHandlers: HandlerMap = {
  async register({ c, body }) {
    const auth = createAuth(c);
    try {
      const created = await auth.api.signUpEmail({
        body: {
          email: body.email.toLowerCase(),
          password: body.password,
          name: body.displayName,
          locale: body.locale,
        },
      });
      return await finishSignIn(c, created.token, undefined);
    } catch (error) {
      // Two registrations of the same address can both pass Better Auth's "exists?" check; the unique index then
      // rejects the loser. Whatever Better Auth reported, if the account now exists the honest answer is "already exists".
      const [existing] = await c.var.db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.email, body.email.toLowerCase()))
        .limit(1);
      if (existing && !(error instanceof ApiException)) {
        throw conflict('An account with this email already exists');
      }
      return mapAuthError(error);
    }
  },

  async login({ c, body }) {
    // Per-account limit in addition to the per-IP limit applied by the router.
    await enforceLimit(c, `login:acct:${await sha256Hex(body.email.toLowerCase())}`, 10, 900);
    const auth = createAuth(c);
    try {
      const signedIn = await auth.api.signInEmail({
        body: { email: body.email.toLowerCase(), password: body.password },
      });
      return await finishSignIn(c, signedIn.token, body.deviceLabel);
    } catch (error) {
      return mapAuthError(error);
    }
  },

  /**
   * Rotation with reuse detection. A refresh token works exactly once; replaying a used token revokes the whole
   * session (every token of that family) and forces a fresh sign-in on that device.
   */
  async refresh({ c, db, body }): Promise<AuthTokens> {
    const tokenHash = await sha256Hex(body.refreshToken);
    const [row] = await db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);
    if (!row) throw unauthenticated('Invalid refresh token');

    const claimed = await db
      .update(refreshTokens)
      .set({ usedAt: nowIso() })
      .where(and(eq(refreshTokens.id, row.id), isNull(refreshTokens.usedAt)))
      .returning({ id: refreshTokens.id });

    if (row.usedAt !== null || claimed.length === 0) {
      // Two requests of the same client racing with the same token: the loser must not log the user out.
      // Within a few seconds of the first use this is "refresh already in progress" (409, session untouched);
      // later replays are treated as theft and revoke the whole session.
      const firstUse = row.usedAt !== null ? Date.parse(row.usedAt) : Date.now();
      if (Date.now() - firstUse <= REFRESH_GRACE_MS) {
        throw conflict(
          'Refresh already in progress. Use the tokens returned by the first request.',
        );
      }
      await db.delete(sessions).where(eq(sessions.id, row.familyId)); // cascades to every refresh token of the family
      throw unauthenticated('Refresh token was already used');
    }
    if (Date.parse(row.expiresAt) <= Date.now()) throw unauthenticated('Refresh token expired');

    const [session] = await db
      .select()
      .from(sessions)
      .where(eq(sessions.id, row.sessionId))
      .limit(1);
    const [user] = session
      ? await db
          .select({ status: users.status })
          .from(users)
          .where(eq(users.id, session.userId))
          .limit(1)
      : [];
    if (!session || session.expiresAt.getTime() <= Date.now())
      throw unauthenticated('Session expired');
    if (user?.status !== 'active') throw forbidden('This account is not active');

    // Sliding 30-day session.
    await db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + REFRESH_TTL_MS), updatedAt: new Date() })
      .where(eq(sessions.id, session.id));
    return issueTokens(c, session.userId, session.id);
  },

  async logout({ db, user }) {
    const { sessionId } = requireUser({ user });
    await db.delete(sessions).where(eq(sessions.id, sessionId));
    return { ok: true as const };
  },

  /** Always answers 200: the response never reveals whether the email has an account. */
  async forgotPassword({ c, body }) {
    const auth = createAuth(c);
    try {
      await auth.api.requestPasswordReset({
        body: {
          email: body.email.toLowerCase(),
          redirectTo: `${c.var.config.appBaseUrl}/reset-password`,
        },
      });
    } catch (error) {
      console.error(
        JSON.stringify({
          level: 'warn',
          msg: 'forgot_password_failed',
          name: error instanceof Error ? error.name : 'unknown',
        }),
      );
    }
    return { ok: true as const };
  },

  async resetPassword({ c, body }) {
    const auth = createAuth(c);
    try {
      await auth.api.resetPassword({ body: { token: body.token, newPassword: body.password } });
    } catch (error) {
      return mapAuthError(error);
    }
    return { ok: true as const };
  },

  // ── Profile ────────────────────────────────────────────────────────────
  async getMe({ db, user }) {
    const { userId } = requireUser({ user });
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) throw notFound('User');
    return toUser(row);
  },

  async updateMe({ c, db, user, body }) {
    const { userId } = requireUser({ user });
    if (body.avatarMediaId === null) await removeAvatar(c, userId);
    const [row] = await db
      .update(users)
      .set({
        updatedAt: new Date(),
        ...(body.displayName !== undefined ? { name: body.displayName } : {}),
        ...(body.locale !== undefined ? { locale: body.locale } : {}),
        ...(body.avatarMediaId === null ? { avatarMediaId: null } : {}),
      })
      .where(eq(users.id, userId))
      .returning();
    if (!row) throw notFound('User');
    return toUser(row);
  },

  /** Removes the account and, through foreign-key cascades, every private record of the reader. */
  async deleteMe({ c, db, user }) {
    const { userId } = requireUser({ user });
    await removeAvatar(c, userId); // the stored image goes with the account
    await db.delete(users).where(eq(users.id, userId));
    return { ok: true as const };
  },

  async listMySessions({ db, user }) {
    const { userId, sessionId } = requireUser({ user });
    const rows = await db.select().from(sessions).where(eq(sessions.userId, userId));
    return {
      items: rows.map((s) => ({
        id: s.id,
        kind: 'user' as const,
        deviceLabel: s.userAgent,
        createdAt: s.createdAt.toISOString(),
        lastUsedAt: s.updatedAt.toISOString(),
        expiresAt: s.expiresAt.toISOString(),
        current: s.id === sessionId,
      })),
    };
  },

  async revokeMySession({ db, user, params }) {
    const { userId } = requireUser({ user });
    const removed = await db
      .delete(sessions)
      .where(and(eq(sessions.id, params.id), eq(sessions.userId, userId)))
      .returning({ id: sessions.id });
    if (removed.length === 0) throw notFound('Session');
    return { ok: true as const };
  },
};
