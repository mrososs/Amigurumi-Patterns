import type { MockDb } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, withUser } from './util.ts';
import { revokeAllSessions, revokeSession } from './tokens.ts';
import { userView } from './views.ts';

/** Removes every private record of a reader in one go (account deletion). */
function purgeReader(db: MockDb, userId: string): void {
  const keep = <T extends { userId: string }>(rows: T[]): T[] =>
    rows.filter((r) => r.userId !== userId);
  db.favorites = keep(db.favorites);
  db.progress = keep(db.progress);
  db.highlights = keep(db.highlights);
  db.notes = keep(db.notes);
  db.reminders = keep(db.reminders);
  db.notifications = keep(db.notifications);
  db.readingPrefs.delete(userId);
  db.notificationPrefs.delete(userId);
  db.devices.delete(userId);
}

export const profileHandlers: HandlerGroup<
  'getMe' | 'updateMe' | 'deleteMe' | 'listMySessions' | 'revokeMySession'
> = {
  getMe: withUser(({ db }, me) => {
    const user = db.users.get(me.userId);
    return user ? ok(userView(user)) : notFound('User');
  }),

  updateMe: withUser(({ db, input }, me) => {
    const user = db.users.get(me.userId);
    if (!user) return notFound('User');
    const body = input.body;
    if (body.avatarMediaId && !db.media.has(body.avatarMediaId)) {
      return fail('validation_failed', 'Unknown avatar media', [
        { path: 'avatarMediaId', message: 'Media asset does not exist' },
      ]);
    }
    if (body.displayName !== undefined) user.displayName = body.displayName;
    if (body.locale !== undefined) user.locale = body.locale;
    if (body.avatarMediaId !== undefined) user.avatarMediaId = body.avatarMediaId;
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
};
