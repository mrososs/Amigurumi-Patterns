import type { MockDb, StoredUser } from '../db.ts';
import { MOCK_CREDENTIALS } from '../fixtures/readers.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { asUser, unauthenticated } from './util.ts';
import {
  createSession,
  issueTokens,
  revokeAllSessions,
  revokeFamily,
  revokeSession,
} from './tokens.ts';
import { issueVerification } from './verification.ts';
import { userView } from './views.ts';
import { recordMail } from '../mailbox.ts';

function findByEmail(db: MockDb, email: string): StoredUser | undefined {
  const wanted = email.trim().toLowerCase();
  return [...db.users.values()].find((u) => u.email.toLowerCase() === wanted);
}

export const authHandlers: HandlerGroup<
  'register' | 'login' | 'refresh' | 'logout' | 'forgotPassword' | 'resetPassword' | 'verifyEmail'
> = {
  register: ({ db, input, now }) => {
    const body = input.body;
    if (findByEmail(db, body.email)) {
      return fail('conflict', 'An account with this email already exists', [
        { path: 'email', message: 'Email already registered' },
      ]);
    }
    const user: StoredUser = {
      id: db.nextId(),
      email: body.email.trim().toLowerCase(),
      password: body.password,
      displayName: body.displayName,
      avatarMediaId: null,
      locale: body.locale,
      status: 'active',
      emailVerifiedAt: null,
      createdAt: now.toISOString(),
      lastActiveAt: now.toISOString(),
      completedBase: 0,
    };
    db.users.set(user.id, user);
    db.notifications.push({
      id: db.nextId(),
      userId: user.id,
      kind: 'announcement',
      title: body.locale === 'ar' ? 'مرحباً بك' : 'Welcome',
      body:
        body.locale === 'ar'
          ? 'شكراً لانضمامك. هذا حساب تجريبي داخل النموذج الأولي.'
          : 'Thanks for joining. This is a prototype account in the mock API.',
      patternId: null,
      readAt: null,
      createdAt: now.toISOString(),
    });
    issueVerification(db, user, now);
    const session = createSession(db, now, user.id, null);
    return ok({ user: userView(user), tokens: issueTokens(db, now, session) }, 201);
  },

  login: ({ db, input, now }) => {
    const user = findByEmail(db, input.body.email);
    if (!user || user.password !== input.body.password || user.status === 'deleted') {
      return fail('unauthenticated', 'Invalid email or password');
    }
    if (user.status === 'suspended') return fail('forbidden', 'This account is suspended');
    user.lastActiveAt = now.toISOString();
    const session = createSession(db, now, user.id, input.body.deviceLabel ?? null);
    return ok({ user: userView(user), tokens: issueTokens(db, now, session) });
  },

  refresh: ({ db, input, now }) => {
    const entry = db.refreshTokens.get(input.body.refreshToken);
    if (!entry || entry.expiresAt <= now.getTime()) {
      return fail('unauthenticated', 'Refresh token is invalid or expired');
    }
    if (entry.used) {
      // Reuse detection: a replayed token kills the whole family, the device must sign in again.
      revokeFamily(db, entry.familyId, now);
      return fail('unauthenticated', 'Refresh token was already used');
    }
    const session = db.sessions.get(entry.sessionId);
    if (!session || session.revokedAt !== null) {
      return fail('unauthenticated', 'Session was revoked');
    }
    const user = db.users.get(entry.userId);
    if (!user || user.status === 'deleted') return fail('unauthenticated', 'Account not found');
    if (user.status === 'suspended') return fail('forbidden', 'This account is suspended');
    entry.used = true;
    session.lastUsedAt = now.toISOString();
    return ok(issueTokens(db, now, session));
  },

  logout: ({ db, session, input, now }) => {
    const reader = asUser(session);
    if (!reader) return unauthenticated();
    revokeSession(db, reader.sessionId, now);
    const refresh = db.refreshTokens.get(input.body.refreshToken);
    if (refresh && refresh.userId === reader.userId) revokeSession(db, refresh.sessionId, now);
    return ok({ ok: true });
  },

  forgotPassword: ({ db, input, now }) => {
    // Always 200: never reveal whether the address has an account.
    const user = findByEmail(db, input.body.email);
    if (user && user.status !== 'deleted') {
      const token = `mock-reset-${user.id}-${db.nextToken()}-${'x'.repeat(8)}`;
      db.resetTokens.set(token, {
        userId: user.id,
        expiresAt: now.getTime() + 30 * 60 * 1000,
        used: false,
      });
      recordMail({ to: user.email, kind: 'reset-password', token, sentAt: now.toISOString() });
    }
    return ok({ ok: true });
  },

  resetPassword: ({ db, input, now }) => {
    const { token, password } = input.body;
    let userId: string | null = null;
    if (token === MOCK_CREDENTIALS.resetToken) {
      userId = findByEmail(db, MOCK_CREDENTIALS.reader.email)?.id ?? null;
    } else {
      const entry = db.resetTokens.get(token);
      if (entry && !entry.used && entry.expiresAt > now.getTime()) {
        entry.used = true;
        userId = entry.userId;
      }
    }
    const user = userId ? db.users.get(userId) : undefined;
    if (!user) {
      return fail('validation_failed', 'Reset token is invalid or expired', [
        { path: 'token', message: 'Invalid or expired token' },
      ]);
    }
    user.password = password;
    revokeAllSessions(db, user.id, now);
    return ok({ ok: true });
  },

  verifyEmail: ({ db, input, now }) => {
    const entry = db.verificationTokens.get(input.body.token);
    const user = entry ? db.users.get(entry.userId) : undefined;
    if (!entry || !user || entry.used || entry.expiresAt <= now.getTime()) {
      return fail('validation_failed', 'Verification token is invalid, used or expired', [
        { path: 'token', message: 'Invalid or expired token' },
      ]);
    }
    entry.used = true;
    user.emailVerifiedAt ??= now.toISOString();
    return ok({ ok: true });
  },
};
