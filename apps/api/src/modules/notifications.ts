import { and, desc, eq, isNull, sql } from 'drizzle-orm';
import { broadcasts, devices, notificationPreferences, notifications } from '@amigurumi/database';
import type { Notification } from '@amigurumi/contracts';
import { sha256Hex } from '../security/crypto.ts';
import { requireAdmin, requireUser, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import { fanOutNotification } from '../services/notify.ts';
import { encryptToken } from '../services/push.ts';
import { conflict, notFound, validationFailed } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import type { Db } from '../db/client.ts';

const MAX_DEVICES = 10;

const toNotification = (r: typeof notifications.$inferSelect): Notification => ({
  id: r.id,
  kind: r.kind,
  title: r.title,
  body: r.body,
  patternId: r.patternId,
  readAt: r.readAt,
  createdAt: r.createdAt,
});

const toBroadcast = (r: typeof broadcasts.$inferSelect) => ({
  id: r.id,
  title: r.title,
  body: r.body,
  audience: r.audience,
  patternId: r.patternId,
  status: r.status,
  scheduledFor: r.scheduledFor,
  sentAt: r.sentAt,
  createdAt: r.createdAt,
});

export async function sendBroadcast(
  db: Db,
  row: typeof broadcasts.$inferSelect,
): Promise<typeof broadcasts.$inferSelect> {
  await fanOutNotification(db, {
    kind: 'announcement',
    title: row.title,
    body: row.body,
    patternId: row.patternId,
    locale: row.audience === 'all' ? null : row.audience,
    broadcastId: row.id,
  });
  const [sent] = await db
    .update(broadcasts)
    .set({ status: 'sent', sentAt: nowIso() })
    .where(eq(broadcasts.id, row.id))
    .returning();
  if (!sent) throw notFound('Broadcast');
  return sent;
}

export const notificationHandlers: HandlerMap = {
  // ── Reader ─────────────────────────────────────────────────────────────
  async listNotifications({ db, user, query }) {
    const { userId } = requireUser({ user });
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(notifications)
      .where(eq(notifications.userId, userId));
    const rows = await db
      .select()
      .from(notifications)
      .where(eq(notifications.userId, userId))
      .orderBy(desc(notifications.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const total = Number(count?.n ?? 0);
    return {
      items: rows.map(toNotification),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async getUnreadCount({ db, user }) {
    const { userId } = requireUser({ user });
    const [row] = await db
      .select({ n: sql<number>`count(*)` })
      .from(notifications)
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return { count: Number(row?.n ?? 0) };
  },

  async markNotificationRead({ db, user, params }) {
    const { userId } = requireUser({ user });
    const [row] = await db
      .update(notifications)
      .set({ readAt: nowIso() })
      .where(and(eq(notifications.id, params.id), eq(notifications.userId, userId)))
      .returning({ id: notifications.id });
    if (!row) throw notFound('Notification');
    return { ok: true as const };
  },

  async markAllNotificationsRead({ db, user }) {
    const { userId } = requireUser({ user });
    await db
      .update(notifications)
      .set({ readAt: nowIso() })
      .where(and(eq(notifications.userId, userId), isNull(notifications.readAt)));
    return { ok: true as const };
  },

  async getNotificationPreferences({ db, user }) {
    const { userId } = requireUser({ user });
    const [row] = await db
      .select()
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, userId))
      .limit(1);
    return {
      newPatterns: row?.newPatterns ?? true,
      reminders: row?.reminders ?? true,
      announcements: row?.announcements ?? true,
    };
  },

  async updateNotificationPreferences({ db, user, body }) {
    const { userId } = requireUser({ user });
    await db
      .insert(notificationPreferences)
      .values({ userId, ...body })
      .onConflictDoUpdate({ target: notificationPreferences.userId, set: body });
    return body;
  },

  /** Stores only a hash of the push token until push delivery is authorised. */
  async registerDevice({ db, config, user, body }) {
    const { userId } = requireUser({ user });
    const tokenHash = await sha256Hex(body.token);
    // The raw token is kept (encrypted) only once push delivery is switched on and a key exists.
    const tokenCiphertext =
      config.pushDeliveryEnabled && config.pushTokenKey
        ? await encryptToken(body.token, config.pushTokenKey)
        : null;
    await db
      .insert(devices)
      .values({
        userId,
        platform: body.platform,
        tokenHash,
        tokenCiphertext,
        locale: body.locale,
        updatedAt: nowIso(),
      })
      .onConflictDoUpdate({
        target: [devices.userId, devices.tokenHash],
        set: {
          locale: body.locale,
          updatedAt: nowIso(),
          ...(tokenCiphertext ? { tokenCiphertext } : {}),
        },
      });
    await db.run(sql`
      delete from devices where user_id = ${userId} and token_hash not in
        (select token_hash from devices where user_id = ${userId} order by updated_at desc limit ${MAX_DEVICES})`);
    return { ok: true as const };
  },

  // ── Administrators ─────────────────────────────────────────────────────
  async adminListBroadcasts({ db, query }) {
    const [count] = await db.select({ n: sql<number>`count(*)` }).from(broadcasts);
    const rows = await db
      .select()
      .from(broadcasts)
      .orderBy(desc(broadcasts.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const total = Number(count?.n ?? 0);
    return {
      items: rows.map(toBroadcast),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async adminCreateBroadcast({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    if (body.scheduledFor && Date.parse(body.scheduledFor) <= Date.now()) {
      throw validationFailed('scheduledFor must be in the future', [
        { path: 'scheduledFor', message: 'must be in the future' },
      ]);
    }
    const [row] = await db
      .insert(broadcasts)
      .values({
        id: uuidv7(),
        title: body.title,
        body: body.body,
        audience: body.audience,
        patternId: body.patternId,
        status: body.scheduledFor ? 'scheduled' : 'draft',
        scheduledFor: body.scheduledFor,
        createdByAdminId: adminId,
        createdAt: nowIso(),
      })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await audit(c, adminId, 'broadcast.create', 'broadcast', row.id, { audience: row.audience });
    return toBroadcast(row);
  },

  async adminSendBroadcast({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const [row] = await db.select().from(broadcasts).where(eq(broadcasts.id, params.id)).limit(1);
    if (!row) throw notFound('Broadcast');
    if (row.status !== 'draft' && row.status !== 'scheduled')
      throw conflict(`A ${row.status} broadcast cannot be sent`);
    const sent = await sendBroadcast(db, row);
    await audit(c, adminId, 'broadcast.send', 'broadcast', row.id);
    return toBroadcast(sent);
  },

  async adminCancelBroadcast({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const [row] = await db.select().from(broadcasts).where(eq(broadcasts.id, params.id)).limit(1);
    if (!row) throw notFound('Broadcast');
    if (row.status !== 'draft' && row.status !== 'scheduled')
      throw conflict(`A ${row.status} broadcast cannot be cancelled`);
    const [cancelled] = await db
      .update(broadcasts)
      .set({ status: 'cancelled' })
      .where(eq(broadcasts.id, row.id))
      .returning();
    if (!cancelled) throw notFound('Broadcast');
    await audit(c, adminId, 'broadcast.cancel', 'broadcast', row.id);
    return toBroadcast(cancelled);
  },
};
