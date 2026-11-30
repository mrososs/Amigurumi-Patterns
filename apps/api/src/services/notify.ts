import { sql } from 'drizzle-orm';
import { notificationDeliveries } from '@amigurumi/database';
import type { Db } from '../db/client.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

export interface FanOut {
  kind: 'new-pattern' | 'announcement';
  title: string;
  body: string;
  patternId: string | null;
  /** Restrict to readers whose app language matches. */
  locale: 'ar' | 'en' | null;
  broadcastId?: string;
}

/** Upper bound per fan-out. D1 Free allows 100 000 row writes per day, so a single publish must never exhaust it. */
export const MAX_RECIPIENTS = 5000;

/**
 * Creates one in-app notification per eligible active reader with a single INSERT … SELECT.
 * Readers who switched the relevant preference off are skipped. Push delivery is a dry-run until FCM credentials
 * and a test recipient are approved: the attempt is recorded as `dry-run / skipped`, nothing is sent.
 */
export async function fanOutNotification(db: Db, input: FanOut): Promise<number> {
  const prefColumn =
    input.kind === 'new-pattern' ? sql.raw('new_patterns') : sql.raw('announcements');
  const localeFilter = input.locale ? sql`and u.locale = ${input.locale}` : sql``;
  const createdAt = nowIso();

  const result = await db.run(sql`
    insert into notifications (id, user_id, kind, title, body, pattern_id, read_at, created_at)
    select
      lower(hex(randomblob(4)) || '-' || hex(randomblob(2)) || '-7' || substr(hex(randomblob(2)), 2) || '-' ||
            substr('89ab', abs(random()) % 4 + 1, 1) || substr(hex(randomblob(2)), 2) || '-' || hex(randomblob(6))),
      u.id, ${input.kind}, ${input.title}, ${input.body}, ${input.patternId}, null, ${createdAt}
    from users u
    where u.status = 'active' ${localeFilter}
      and not exists (select 1 from notification_preferences np where np.user_id = u.id and np.${prefColumn} = 0)
    limit ${MAX_RECIPIENTS}
  `);
  const count = result.meta.changes;

  await db.insert(notificationDeliveries).values([
    {
      id: uuidv7(),
      broadcastId: input.broadcastId ?? null,
      notificationId: null,
      channel: 'in-app',
      status: 'sent',
      detail: `${count} recipients`,
      createdAt,
    },
    {
      id: uuidv7(),
      broadcastId: input.broadcastId ?? null,
      notificationId: null,
      channel: 'dry-run',
      status: 'skipped',
      detail: 'push provider not configured',
      createdAt,
    },
  ]);
  return count;
}
