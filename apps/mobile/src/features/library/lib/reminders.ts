import { ReminderInputSchema, type Reminder } from '@amigurumi/contracts';

export type ReminderRepeat = Reminder['repeat'];

/** What the reminder sheet edits. `time` is local wall-clock `HH:mm`, `date` is `YYYY-MM-DD` (only for `once`). */
export interface ReminderDraft {
  title: string;
  patternId: string | null;
  time: string;
  repeat: ReminderRepeat;
  weekdays: number[];
  date: string | null;
  enabled: boolean;
}

export type ReminderField = 'title' | 'date' | 'time' | 'weekdays' | 'generic';
export type ReminderErrors = Partial<Record<ReminderField, true>>;

/** A validated reminder, exactly what `createReminder` / `updateReminder` accept. */
export type ReminderInput = ReturnType<typeof ReminderInputSchema.parse>;

export type ReminderValidation =
  { ok: true; input: ReminderInput } | { ok: false; errors: ReminderErrors };

export function localTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

const pad = (n: number): string => String(n).padStart(2, '0');

/** `YYYY-MM-DD` of a Date in local time (not UTC). */
export function toLocalDate(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function toLocalTime(date: Date): string {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export interface QuickSlot {
  key: 'tonight' | 'tomorrow' | 'weekend';
  date: string;
  time: string;
  /** Tonight is not offered once its time has passed. */
  available: boolean;
}

/** The three quick choices of the design: tonight 8 PM, tomorrow 8 PM, the coming Saturday 10 AM. */
export function quickSlots(now: Date): QuickSlot[] {
  const tonight = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 20, 0);
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const untilSaturday = (6 - now.getDay() + 7) % 7 || 7;
  const weekend = new Date(now.getFullYear(), now.getMonth(), now.getDate() + untilSaturday);
  return [
    { key: 'tonight', date: toLocalDate(tonight), time: '20:00', available: tonight > now },
    { key: 'tomorrow', date: toLocalDate(tomorrow), time: '20:00', available: true },
    { key: 'weekend', date: toLocalDate(weekend), time: '10:00', available: true },
  ];
}

/** A new reminder starts as "tomorrow evening", the design's preselected choice. */
export function newDraft(now: Date, patternId: string | null = null, title = ''): ReminderDraft {
  const tomorrow = quickSlots(now)[1];
  return {
    title,
    patternId,
    time: tomorrow?.time ?? '20:00',
    repeat: 'once',
    weekdays: [],
    date: tomorrow?.date ?? toLocalDate(now),
    enabled: true,
  };
}

export function draftFromReminder(reminder: Reminder): ReminderDraft {
  return {
    title: reminder.title,
    patternId: reminder.patternId,
    time: reminder.time,
    repeat: reminder.repeat,
    weekdays: [...reminder.weekdays],
    date: reminder.date,
    enabled: reminder.enabled,
  };
}

/**
 * Validates a draft with the SAME schema the API uses (`ReminderInputSchema`) and maps the first problems to the field
 * that needs attention. The input is normalised: weekdays only for weekly, a date only for once.
 */
export function validateReminder(draft: ReminderDraft, timezone: string): ReminderValidation {
  const candidate = {
    patternId: draft.patternId,
    title: draft.title.trim(),
    time: draft.time,
    repeat: draft.repeat,
    weekdays: draft.repeat === 'weekly' ? [...new Set(draft.weekdays)].sort((a, b) => a - b) : [],
    date: draft.repeat === 'once' ? draft.date : null,
    timezone,
    enabled: draft.enabled,
  };
  const result = ReminderInputSchema.safeParse(candidate);
  if (result.success) return { ok: true, input: result.data };

  const errors: ReminderErrors = {};
  for (const issue of result.error.issues) {
    const field = issue.path[0];
    if (field === 'title' || field === 'date' || field === 'time' || field === 'weekdays') {
      errors[field] = true;
    } else {
      errors.generic = true;
    }
  }
  return { ok: false, errors };
}

export const WEEKDAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

/** Local `Date` for a reminder's `HH:mm` (on an arbitrary day) so it can be formatted in the UI language. */
export function timeToDate(time: string): Date {
  const [h = '0', m = '0'] = time.split(':');
  return new Date(2000, 0, 1, Number(h), Number(m));
}
