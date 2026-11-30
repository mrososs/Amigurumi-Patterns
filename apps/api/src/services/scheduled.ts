import { and, eq, lt, lte } from 'drizzle-orm';
import {
  adminSessions,
  analyticsEvents,
  broadcasts,
  mediaAssets,
  patterns,
  rateLimits,
} from '@amigurumi/database';
import { createDb } from '../db/client.ts';
import type { Bindings } from '../env.ts';
import { loadConfig } from '../config/config.ts';
import { sendBroadcast } from '../modules/notifications.ts';
import { createFcmClient, dispatchPush } from './push.ts';
import { runReminders } from './reminders.ts';
import { fanOutNotification } from './notify.ts';
import { nowIso } from '../utils/ids.ts';

const DAY_MS = 24 * 60 * 60 * 1000;
const ANALYTICS_RETENTION_MS = 90 * DAY_MS;

/**
 * Runs every 5 minutes (staging/production crons). Idempotent: each step only touches rows that are due, and a second
 * run in the same minute finds nothing to do. Cheap on D1: indexed lookups and one small DELETE per table.
 */
export async function runScheduled(env: Bindings): Promise<void> {
  const db = createDb(env.DB);
  const now = nowIso();

  const due = await db
    .select()
    .from(patterns)
    .where(and(eq(patterns.status, 'scheduled'), lte(patterns.scheduledFor, now)));
  for (const row of due) {
    const claimed = await db
      .update(patterns)
      .set({ status: 'published', publishedAt: now, scheduledFor: null, updatedAt: now })
      .where(and(eq(patterns.id, row.id), eq(patterns.status, 'scheduled')))
      .returning({ id: patterns.id });
    if (claimed.length > 0) {
      await fanOutNotification(db, {
        kind: 'new-pattern',
        title: row.title,
        body: row.summary.slice(0, 200),
        patternId: row.id,
        locale: row.locale,
      });
    }
  }

  const dueBroadcasts = await db
    .select()
    .from(broadcasts)
    .where(and(eq(broadcasts.status, 'scheduled'), lte(broadcasts.scheduledFor, now)));
  for (const row of dueBroadcasts) {
    const claimed = await db
      .update(broadcasts)
      .set({ status: 'draft' }) // claim: prevents a concurrent run from sending twice
      .where(and(eq(broadcasts.id, row.id), eq(broadcasts.status, 'scheduled')))
      .returning();
    if (claimed.length > 0) await sendBroadcast(db, row);
  }

  // Reminder notifications and push delivery. Both stay off until push delivery is approved and configured; until then
  // reminders remain local notifications scheduled by the app itself.
  const config = loadConfig(env);
  let pushed = 0;
  if (config.pushDeliveryEnabled && config.fcmServiceAccount) {
    await runReminders(db);
    pushed = (await dispatchPush(db, config, createFcmClient(config.fcmServiceAccount))).sent;
  }

  // Abandoned uploads: a "pending" asset that was never completed within an hour is deleted with its file.
  const stale = await db
    .select({ id: mediaAssets.id, key: mediaAssets.r2Key })
    .from(mediaAssets)
    .where(
      and(
        eq(mediaAssets.state, 'pending'),
        lt(mediaAssets.createdAt, new Date(Date.now() - 3_600_000).toISOString()),
      ),
    )
    .limit(50);
  for (const asset of stale) {
    await env.MEDIA?.delete(asset.key);
    await db.delete(mediaAssets).where(eq(mediaAssets.id, asset.id));
  }

  // Housekeeping.
  await db
    .delete(rateLimits)
    .where(lt(rateLimits.windowStart, Math.floor(Date.now() / 1000) - 86_400));
  await db.delete(adminSessions).where(lt(adminSessions.expiresAt, now));
  await db
    .delete(analyticsEvents)
    .where(
      lt(analyticsEvents.occurredAt, new Date(Date.now() - ANALYTICS_RETENTION_MS).toISOString()),
    );
  console.log(
    JSON.stringify({
      level: 'info',
      msg: 'scheduled_run',
      published: due.length,
      broadcasts: dueBroadcasts.length,
      pushed,
    }),
  );
}
