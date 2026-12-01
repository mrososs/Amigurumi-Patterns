import { BroadcastInputSchema } from '@amigurumi/contracts';

/** Recommended lengths shown by the counters. Stricter than the contract so lock-screen text is not cut off. */
export const TITLE_LIMIT = 60;
export const BODY_LIMIT = 140;

export type Audience = 'all' | 'ar' | 'en';

export interface ComposeForm {
  title: string;
  body: string;
  audience: Audience;
  patternId: string;
  /** `datetime-local` value (`YYYY-MM-DDTHH:mm`, local time) or empty. */
  scheduleAt: string;
}

export function emptyCompose(): ComposeForm {
  return { title: '', body: '', audience: 'all', patternId: '', scheduleAt: '' };
}

export type ComposeIntent = 'draft' | 'schedule' | 'send';
export type ComposeError = 'titleRequired' | 'messageRequired' | 'past' | 'invalid';

/** Parses a `datetime-local` value as local time. Returns null when empty or invalid. */
export function parseLocalDateTime(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Request body for `adminCreateBroadcast`. `scheduledFor` is only set when the intent is to schedule. */
export function toBroadcastInput(form: ComposeForm, intent: ComposeIntent) {
  const when = intent === 'schedule' ? parseLocalDateTime(form.scheduleAt) : null;
  return {
    title: form.title.trim(),
    body: form.body.trim(),
    audience: form.audience,
    patternId: form.patternId || null,
    scheduledFor: when ? when.toISOString() : null,
  };
}

/** Everything wrong with the form for this intent: a first error per field. */
export function validateCompose(
  form: ComposeForm,
  intent: ComposeIntent,
  now: Date = new Date(),
): Partial<Record<'title' | 'body' | 'scheduleAt', ComposeError>> {
  const errors: Partial<Record<'title' | 'body' | 'scheduleAt', ComposeError>> = {};
  if (!form.title.trim()) errors.title = 'titleRequired';
  else if (form.title.trim().length > TITLE_LIMIT) errors.title = 'invalid';
  if (!form.body.trim()) errors.body = 'messageRequired';
  else if (form.body.trim().length > BODY_LIMIT) errors.body = 'invalid';

  if (intent === 'schedule') {
    const when = parseLocalDateTime(form.scheduleAt);
    if (!when || when.getTime() <= now.getTime()) errors.scheduleAt = 'past';
  }

  if (Object.keys(errors).length === 0) {
    const parsed = BroadcastInputSchema.safeParse(toBroadcastInput(form, intent));
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const head = issue.path[0];
        if (head === 'title') errors.title = 'invalid';
        else if (head === 'body') errors.body = 'invalid';
        else if (head === 'scheduledFor') errors.scheduleAt = 'invalid';
      }
    }
  }
  return errors;
}

/** `datetime-local` string for "now plus one hour", the default of the schedule picker. */
export function defaultScheduleValue(now: Date = new Date()): string {
  const later = new Date(now.getTime() + 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${later.getFullYear()}-${pad(later.getMonth() + 1)}-${pad(later.getDate())}T${pad(later.getHours())}:${pad(later.getMinutes())}`;
}

export type HistoryTab = 'all' | 'sent' | 'scheduled' | 'drafts';
export const HISTORY_TABS: readonly HistoryTab[] = ['all', 'sent', 'scheduled', 'drafts'];

export function matchesTab(status: string, tab: HistoryTab): boolean {
  if (tab === 'all') return true;
  if (tab === 'drafts') return status === 'draft';
  return status === tab;
}
