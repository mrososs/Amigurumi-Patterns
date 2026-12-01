import { and, eq, sql } from 'drizzle-orm';
import {
  notificationPreferences,
  notifications,
  reminderRuns,
  reminders,
  users,
} from '@amigurumi/database';
import type { Db } from '../db/client.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

/** How far back a missed cron tick is still honoured. The cron runs every 5 minutes, so this tolerates two missed runs. */
export const REMINDER_GRACE_MINUTES = 15;
export const MAX_REMINDERS_PER_RUN = 200;

type ReminderRow = typeof reminders.$inferSelect;

interface LocalClock {
  date: string; // YYYY-MM-DD in the reminder's own time zone
  minutes: number; // minutes since local midnight
}

const DAY_MS = 86_400_000;

/** The wall-clock date and time of `instant` in an IANA time zone. Returns null for an unknown zone. */
export function localClock(instant: Date, timeZone: string): LocalClock | null {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    }).formatToParts(instant);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
    return {
      date: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: Number(get('hour')) * 60 + Number(get('minute')),
    };
  } catch {
    return null;
  }
}

const shiftDate = (date: string, days: number): string =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);

const weekdayOf = (date: string): number => new Date(`${date}T00:00:00Z`).getUTCDay();

/**
 * The fire key (`YYYY-MM-DDTHH:mm` in the reminder's time zone) when the reminder is due at `now`, otherwise null.
 * "Due" means its local time passed within the grace window. Looks at today and yesterday so a reminder just before
 * midnight still fires when the cron runs just after it.
 */
export function dueFireKey(
  reminder: Pick<ReminderRow, 'time' | 'repeat' | 'weekdaysJson' | 'date' | 'timezone' | 'enabled'>,
  now: Date,
): string | null {
  if (!reminder.enabled) return null;
  const clock = localClock(now, reminder.timezone);
  if (!clock) return null;
  const [hh, mm] = reminder.time.split(':').map(Number);
  if (hh === undefined || mm === undefined || Number.isNaN(hh) || Number.isNaN(mm)) return null;
  const target = hh * 60 + mm;
  const weekdays = JSON.parse(reminder.weekdaysJson) as number[];

  for (const offset of [0, -1]) {
    const date = shiftDate(clock.date, offset);
    const applies =
      reminder.repeat === 'daily' ||
      (reminder.repeat === 'weekly' && weekdays.includes(weekdayOf(date))) ||
      (reminder.repeat === 'once' && reminder.date === date);
    if (!applies) continue;
    const elapsed = clock.minutes + (offset === 0 ? 0 : 1440) - target;
    if (elapsed >= 0 && elapsed < REMINDER_GRACE_MINUTES) return `${date}T${reminder.time}`;
  }
  return null;
}

const COPY = {
  en: (title: string) => ({ title, body: 'Your crochet reminder is due.' }),
  ar: (title: string) => ({ title, body: 'حان موعد تذكيرك بالكروشيه.' }),
};

/**
 * Creates the in-app notification for every reminder that is due now. Idempotent: `reminder_runs (reminder_id, fire_key)`
 * is claimed with a conditional insert, so overlapping or repeated cron runs fire each occurrence once. Respects the
 * reader's "reminders" preference and skips suspended accounts. One-off reminders switch themselves off afterwards.
 * The push for these notifications is a separate step (services/push.ts) and only runs when push delivery is enabled.
 */
export async function runReminders(db: Db, now: Date = new Date()): Promise<{ fired: number }> {
  const candidates = await db
    .select()
    .from(reminders)
    .where(eq(reminders.enabled, true))
    .limit(MAX_REMINDERS_PER_RUN * 5);

  let fired = 0;
  for (const reminder of candidates) {
    if (fired >= MAX_REMINDERS_PER_RUN) break;
    const key = dueFireKey(reminder, now);
    if (!key) continue;

    const claimed = await db
      .insert(reminderRuns)
      .values({ reminderId: reminder.id, fireKey: key, createdAt: nowIso() })
      .onConflictDoNothing()
      .returning({ id: reminderRuns.reminderId });
    if (claimed.length === 0) continue;

    const [owner] = await db
      .select({ status: users.status, locale: users.locale })
      .from(users)
      .where(eq(users.id, reminder.userId));
    const [pref] = await db
      .select({ enabled: notificationPreferences.reminders })
      .from(notificationPreferences)
      .where(eq(notificationPreferences.userId, reminder.userId));
    if (owner?.status === 'active' && (pref?.enabled ?? true)) {
      const copy = COPY[owner.locale === 'ar' ? 'ar' : 'en'](reminder.title);
      await db.insert(notifications).values({
        id: uuidv7(),
        userId: reminder.userId,
        kind: 'reminder',
        title: copy.title,
        body: copy.body,
        patternId: reminder.patternId,
        readAt: null,
        createdAt: nowIso(),
      });
      fired += 1;
    }
    if (reminder.repeat === 'once') {
      await db
        .update(reminders)
        .set({ enabled: false })
        .where(and(eq(reminders.id, reminder.id), eq(reminders.repeat, 'once')));
    }
  }

  // Dedupe rows older than a week are no longer needed.
  await db.run(
    sql`delete from reminder_runs where created_at < ${new Date(now.getTime() - 7 * DAY_MS).toISOString()}`,
  );
  return { fired };
}
