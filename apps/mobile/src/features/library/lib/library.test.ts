import { describe, expect, it } from 'vitest';
import type { PatternSummary, StickyNote } from '@amigurumi/contracts';
import { groupNotesByPattern } from './notes.ts';
import {
  draftFromReminder,
  newDraft,
  quickSlots,
  toLocalDate,
  validateReminder,
  type ReminderDraft,
} from './reminders.ts';

const TZ = 'Africa/Cairo';
const PATTERN_A = '0197a1f0-0000-7000-8000-0000000007d0';
const PATTERN_B = '0197a1f0-0000-7000-8000-0000000007d1';

function draft(patch: Partial<ReminderDraft> = {}): ReminderDraft {
  return {
    title: 'Finish Ellie',
    patternId: PATTERN_A,
    time: '20:00',
    repeat: 'once',
    weekdays: [],
    date: '2026-12-02',
    enabled: true,
    ...patch,
  };
}

describe('reminder validation (the same schema the API uses)', () => {
  it('accepts a one-off reminder and normalises it', () => {
    const result = validateReminder(draft({ weekdays: [3, 1] }), TZ);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.input).toMatchObject({
      repeat: 'once',
      date: '2026-12-02',
      weekdays: [], // weekdays are dropped unless the reminder is weekly
      timezone: TZ,
      title: 'Finish Ellie',
    });
  });

  it('requires a date for once, and ignores the date for daily', () => {
    const noDate = validateReminder(draft({ date: null }), TZ);
    expect(noDate).toEqual({ ok: false, errors: { date: true } });

    const daily = validateReminder(draft({ repeat: 'daily', date: '2026-12-02' }), TZ);
    expect(daily.ok && daily.input.date).toBe(null);
  });

  it('requires at least one weekday for weekly and sorts them', () => {
    expect(validateReminder(draft({ repeat: 'weekly', weekdays: [], date: null }), TZ)).toEqual({
      ok: false,
      errors: { weekdays: true },
    });
    const ok = validateReminder(draft({ repeat: 'weekly', weekdays: [5, 1, 5], date: null }), TZ);
    expect(ok.ok && ok.input.weekdays).toEqual([1, 5]);
  });

  it('rejects an empty title and a malformed time', () => {
    const result = validateReminder(draft({ title: '   ', time: '25:61' }), TZ);
    expect(result).toEqual({ ok: false, errors: { title: true, time: true } });
  });

  it('allows a reminder without a linked pattern', () => {
    const result = validateReminder(draft({ patternId: null }), TZ);
    expect(result.ok && result.input.patternId).toBeNull();
  });

  it('round-trips a stored reminder into a draft', () => {
    const stored = {
      id: '0197a1f0-0000-7000-8000-000000000f01',
      patternId: PATTERN_B,
      title: 'Back to Badr',
      time: '09:30',
      repeat: 'weekly' as const,
      weekdays: [5],
      date: null,
      timezone: TZ,
      enabled: false,
      createdAt: '2026-11-30T10:00:00.000Z',
    };
    const d = draftFromReminder(stored);
    const result = validateReminder(d, stored.timezone);
    expect(result.ok && result.input).toMatchObject({
      enabled: false,
      weekdays: [5],
      time: '09:30',
    });
  });
});

describe('quick reminder times', () => {
  it('offers tonight at 8 PM, tomorrow at 8 PM and the coming Saturday at 10 AM', () => {
    const wednesday = new Date(2026, 11, 2, 14, 0); // Wed 2 Dec 2026, 2 PM
    const [tonight, tomorrow, weekend] = quickSlots(wednesday);
    expect(tonight).toMatchObject({ date: '2026-12-02', time: '20:00', available: true });
    expect(tomorrow).toMatchObject({ date: '2026-12-03', time: '20:00' });
    expect(weekend).toMatchObject({ date: '2026-12-05', time: '10:00' });
  });

  it('does not offer tonight once 8 PM has passed, and weekend is never today', () => {
    const saturdayNight = new Date(2026, 11, 5, 21, 0);
    const slots = quickSlots(saturdayNight);
    expect(slots[0]?.available).toBe(false);
    expect(slots[2]?.date).toBe('2026-12-12');
  });

  it('starts a new reminder as tomorrow evening', () => {
    const now = new Date(2026, 11, 2, 9, 0);
    expect(newDraft(now, PATTERN_A, 'Hello')).toMatchObject({
      date: toLocalDate(new Date(2026, 11, 3)),
      time: '20:00',
      repeat: 'once',
      patternId: PATTERN_A,
      title: 'Hello',
    });
  });
});

describe('notes grouped by pattern', () => {
  const summary = (id: string, title: string): PatternSummary => ({ id, title }) as PatternSummary;
  const patterns = new Map([
    [PATTERN_A, summary(PATTERN_A, 'Ellie the Elephant')],
    [PATTERN_B, summary(PATTERN_B, 'Badr and Anis')],
  ]);
  const anchor = (quote: string) => ({
    blockId: 'b_block0001',
    start: 0,
    end: quote.length,
    quote,
    prefix: '',
    suffix: '',
    articleRevision: 1,
  });
  const note = (
    id: string,
    patternId: string,
    quote: string,
    body: string,
    updatedAt: string,
  ): StickyNote => ({
    id,
    patternId,
    anchor: anchor(quote),
    body,
    color: 'yellow',
    createdAt: updatedAt,
    updatedAt,
  });
  const notes = [
    note(
      '0197a1f0-0000-7000-8000-00000000a001',
      PATTERN_A,
      'inc in every stitch',
      'Use a marker',
      '2026-11-28T10:00:00.000Z',
    ),
    note(
      '0197a1f0-0000-7000-8000-00000000a002',
      PATTERN_B,
      'Cotton yarn',
      'Buy apricot',
      '2026-11-30T10:00:00.000Z',
    ),
    note(
      '0197a1f0-0000-7000-8000-00000000a003',
      PATTERN_A,
      'Eyes 7 mm',
      'Glue first',
      '2026-11-29T10:00:00.000Z',
    ),
  ];

  it('groups by pattern with the most recently edited group and note first', () => {
    const groups = groupNotesByPattern(notes, '', patterns);
    expect(groups.map((g) => g.patternId)).toEqual([PATTERN_B, PATTERN_A]);
    expect(groups[1]?.notes.map((n) => n.body)).toEqual(['Glue first', 'Use a marker']);
    expect(groups[0]?.pattern?.title).toBe('Badr and Anis');
  });

  it('searches quote, note text and pattern title', () => {
    expect(groupNotesByPattern(notes, 'marker', patterns).map((g) => g.patternId)).toEqual([
      PATTERN_A,
    ]);
    expect(groupNotesByPattern(notes, 'COTTON', patterns)[0]?.notes).toHaveLength(1);
    expect(groupNotesByPattern(notes, 'badr', patterns)[0]?.patternId).toBe(PATTERN_B);
    expect(groupNotesByPattern(notes, 'nothing like this', patterns)).toEqual([]);
  });

  it('keeps notes of patterns that are not in the library, without a title', () => {
    const groups = groupNotesByPattern(notes, '', new Map());
    expect(groups).toHaveLength(2);
    expect(groups[0]?.pattern).toBeUndefined();
  });
});
