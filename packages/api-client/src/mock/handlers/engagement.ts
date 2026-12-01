import type { NotificationPreferences } from '../contract-types.ts';
import { MAX_ANALYTICS_EVENTS } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withUser, withoutOwner } from './util.ts';

const DEFAULT_NOTIFICATION_PREFS: NotificationPreferences = {
  newPatterns: true,
  reminders: true,
  announcements: true,
};

export const engagementHandlers: HandlerGroup<
  | 'listReminders'
  | 'createReminder'
  | 'updateReminder'
  | 'deleteReminder'
  | 'listNotifications'
  | 'getUnreadCount'
  | 'markNotificationRead'
  | 'markAllNotificationsRead'
  | 'getNotificationPreferences'
  | 'updateNotificationPreferences'
  | 'registerDevice'
  | 'ingestAnalytics'
> = {
  listReminders: withUser(({ db }, me) =>
    ok({
      items: db.reminders
        .filter((r) => r.userId === me.userId)
        .sort((a, b) => a.time.localeCompare(b.time))
        .map(withoutOwner),
    }),
  ),

  createReminder: withUser(({ db, input, now }, me) => {
    const body = input.body;
    if (body.patternId && !db.patterns.has(body.patternId)) {
      return fail('validation_failed', 'Unknown pattern', [
        { path: 'patternId', message: 'Pattern does not exist' },
      ]);
    }
    const reminder = { id: db.nextId(), userId: me.userId, createdAt: now.toISOString(), ...body };
    db.reminders.push(reminder);
    return ok(withoutOwner(reminder), 201);
  }),

  updateReminder: withUser(({ db, input }, me) => {
    const existing = db.reminders.find((r) => r.id === input.params.id);
    if (!existing || existing.userId !== me.userId) return notFound('Reminder');
    // A reminder mirrored from a notebook note is managed through the note only.
    if (existing.notebookNoteId)
      return fail('conflict', 'This reminder belongs to a notebook note');
    const body = input.body;
    if (body.patternId && !db.patterns.has(body.patternId)) {
      return fail('validation_failed', 'Unknown pattern', [
        { path: 'patternId', message: 'Pattern does not exist' },
      ]);
    }
    Object.assign(existing, body);
    return ok(withoutOwner(existing));
  }),

  deleteReminder: withUser(({ db, input }, me) => {
    const index = db.reminders.findIndex((r) => r.id === input.params.id);
    const row = db.reminders[index];
    if (!row || row.userId !== me.userId) return notFound('Reminder');
    if (row.notebookNoteId) return fail('conflict', 'This reminder belongs to a notebook note');
    db.reminders.splice(index, 1);
    return ok({ ok: true });
  }),

  listNotifications: withUser(({ db, input }, me) => {
    const rows = db.notifications
      .filter((n) => n.userId === me.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(withoutOwner);
    return ok(paginate(rows, input.query.page, input.query.pageSize));
  }),

  getUnreadCount: withUser(({ db }, me) =>
    ok({
      count: db.notifications.filter((n) => n.userId === me.userId && n.readAt === null).length,
    }),
  ),

  markNotificationRead: withUser(({ db, input, now }, me) => {
    const row = db.notifications.find((n) => n.id === input.params.id);
    if (!row || row.userId !== me.userId) return notFound('Notification');
    row.readAt ??= now.toISOString();
    return ok({ ok: true });
  }),

  markAllNotificationsRead: withUser(({ db, now }, me) => {
    for (const n of db.notifications) {
      if (n.userId === me.userId) n.readAt ??= now.toISOString();
    }
    return ok({ ok: true });
  }),

  getNotificationPreferences: withUser(({ db }, me) =>
    ok(db.notificationPrefs.get(me.userId) ?? DEFAULT_NOTIFICATION_PREFS),
  ),

  updateNotificationPreferences: withUser(({ db, input }, me) => {
    db.notificationPrefs.set(me.userId, input.body);
    return ok(input.body);
  }),

  registerDevice: withUser(({ db, input, now }, me) => {
    db.devices.set(me.userId, {
      token: input.body.token,
      locale: input.body.locale,
      updatedAt: now.toISOString(),
    });
    return ok({ ok: true });
  }),

  // Public and anonymous: the batch is validated by the route schema (flat primitive props only).
  ingestAnalytics: ({ db, input }) => {
    for (const event of input.body.events) {
      db.analyticsEvents.push(event);
      const pattern = event.patternId ? db.patterns.get(event.patternId) : undefined;
      if (pattern && event.name === 'pattern_open') pattern.views += 1;
      if (pattern && event.name === 'pattern_complete') pattern.completions += 1;
    }
    if (db.analyticsEvents.length > MAX_ANALYTICS_EVENTS) {
      db.analyticsEvents.splice(0, db.analyticsEvents.length - MAX_ANALYTICS_EVENTS);
    }
    return ok({ ok: true }, 202);
  },
};
