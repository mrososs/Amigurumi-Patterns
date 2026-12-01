import type { MockDb } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, withUser } from './util.ts';
import { revokeAllSessions, revokeSession } from './tokens.ts';
import { issueVerification } from './verification.ts';
import { userView } from './views.ts';

const RESEND_LIMIT = 3;
const RESEND_WINDOW_MS = 60_000;

/** Removes every private record of a reader in one go (account deletion). */
function purgeReader(db: MockDb, userId: string): void {
  const keep = <T extends { userId: string }>(rows: T[]): T[] =>
    rows.filter((r) => r.userId !== userId);
  db.favorites = keep(db.favorites);
  db.progress = keep(db.progress);
  db.highlights = keep(db.highlights);
  db.notes = keep(db.notes);
  db.notebookNotes = keep(db.notebookNotes);
  db.reminders = keep(db.reminders);
  db.notifications = keep(db.notifications);
  db.readingPrefs.delete(userId);
  db.notificationPrefs.delete(userId);
  db.devices.delete(userId);
  db.avatars.delete(userId);
  db.verificationResends.delete(userId);
}

export const profileHandlers: HandlerGroup<
  | 'getMe'
  | 'updateMe'
  | 'deleteMe'
  | 'listMySessions'
  | 'revokeMySession'
  | 'resendVerification'
  | 'deleteMyAvatar'
> = {
  getMe: withUser(({ db }, me) => {
    const user = db.users.get(me.userId);
    return user ? ok(userView(user)) : notFound('User');
  }),

  updateMe: withUser(({ db, input }, me) => {
    const user = db.users.get(me.userId);
    if (!user) return notFound('User');
    const body = input.body;
    if (body.displayName !== undefined) user.displayName = body.displayName;
    if (body.locale !== undefined) user.locale = body.locale;
    // Only `null` is accepted: uploading a new avatar goes through `PUT /me/avatar`.
    if (body.avatarMediaId === null) {
      user.avatarMediaId = null;
      db.avatars.delete(user.id);
    }
    return ok(userView(user));
  }),

  deleteMe: withUser(({ db, now }, me) => {
    revokeAllSessions(db, me.userId, now);
    purgeReader(db, me.userId);
    db.users.delete(me.userId);
    return ok({ ok: true });
  }),

  listMySessions: withUser(({ db }, me) =>
    ok({
      items: [...db.sessions.values()]
        .filter((s) => s.userId === me.userId && s.revokedAt === null)
        .sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))
        .map((s) => ({
          id: s.id,
          kind: 'user' as const,
          deviceLabel: s.deviceLabel,
          createdAt: s.createdAt,
          lastUsedAt: s.lastUsedAt,
          expiresAt: s.expiresAt,
          current: s.id === me.sessionId,
        })),
    }),
  ),

  revokeMySession: withUser(({ db, input, now }, me) => {
    const session = db.sessions.get(input.params.id);
    // A session of another reader answers 404, never 403.
    if (!session || session.userId !== me.userId) return notFound('Session');
    revokeSession(db, session.id, now);
    return ok({ ok: true });
  }),

  resendVerification: withUser(({ db, now }, me) => {
    const user = db.users.get(me.userId);
    if (!user) return notFound('User');
    // Already verified: nothing to send, and it does not count against the limit.
    if (user.emailVerifiedAt !== null) return ok({ ok: true });
    const recent = (db.verificationResends.get(user.id) ?? []).filter(
      (at) => now.getTime() - at < RESEND_WINDOW_MS,
    );
    if (recent.length >= RESEND_LIMIT) {
      return fail('rate_limited', 'Too many verification emails. Try again in a minute');
    }
    db.verificationResends.set(user.id, [...recent, now.getTime()]);
    issueVerification(db, user, now);
    return ok({ ok: true });
  }),

  deleteMyAvatar: withUser(({ db }, me) => {
    const user = db.users.get(me.userId);
    if (!user) return notFound('User');
    db.avatars.delete(user.id);
    user.avatarMediaId = null;
    return ok(userView(user));
  }),
};
