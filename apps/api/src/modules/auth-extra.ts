import { eq } from 'drizzle-orm';
import { users } from '@amigurumi/database';
import { requireUser, type HandlerMap } from '../routes/define.ts';
import { enforceLimit } from '../security/rate-limit.ts';
import { createAuth, toUser } from '../services/auth.ts';
import { removeAvatar } from '../services/avatar.ts';
import { notFound, validationFailed } from '../utils/errors.ts';

/** Contract update 2: email verification and avatar removal. */
export const authExtraHandlers: HandlerMap = {
  async verifyEmail({ c, body }) {
    try {
      await createAuth(c).api.verifyEmail({ query: { token: body.token } });
    } catch (error) {
      // Distinguish the two cases so the app can show two messages: details[0] = { path: 'token', message: 'expired' | 'invalid' }.
      const raw = (error as { body?: { code?: unknown } }).body?.code;
      const code = typeof raw === 'string' ? raw : '';
      const reason = /EXPIRED/i.test(code) ? 'expired' : 'invalid';
      throw validationFailed('The verification link is invalid or has expired', [
        { path: 'token', message: reason },
      ]);
    }
    return { ok: true as const };
  },

  async resendVerification({ c, db, user }) {
    const { userId } = requireUser({ user });
    await enforceLimit(c, `resendVerification:acct:${userId}`, 3, 3600);
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) throw notFound('User');
    if (!row.emailVerified) {
      await createAuth(c).api.sendVerificationEmail({ body: { email: row.email } });
    }
    return { ok: true as const };
  },

  async deleteMyAvatar({ c, db, user }) {
    const { userId } = requireUser({ user });
    await removeAvatar(c, userId);
    const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
    if (!row) throw notFound('User');
    return toUser(row);
  },
};
