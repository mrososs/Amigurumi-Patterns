import { describe, expect, it } from 'vitest';
import type { ChecklistItem, NotebookNote } from '@amigurumi/contracts';
import {
  DEFAULT_LIST_PARAMS,
  addDays,
  checklistProgress,
  dueState,
  emptyFields,
  isFiltered,
  listQuery,
  matchesParams,
  moveItem,
  normalizeText,
  retype,
  snippet,
  todayIso,
} from './model.ts';

const item = (n: number, done = false, quantity: string | null = null): ChecklistItem => ({
  id: `0190a000-0000-7000-8000-00000000000${n}`,
  text: `Item ${n}`,
  done,
  quantity,
});

function note(overrides: Partial<NotebookNote> = {}): NotebookNote {
  return {
    id: '0190a000-0000-7000-8000-0000000000aa',
    ...emptyFields('note'),
    title: 'A note',
    completedAt: null,
    archivedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('checklistProgress', () => {
  it('counts done items and gives a ratio for the progress bar', () => {
    expect(checklistProgress({ items: [item(1, true), item(2), item(3, true), item(4)] })).toEqual({
      done: 2,
      total: 4,
      ratio: 0.5,
    });
  });
  it('is null for a note without items (no bar is drawn)', () => {
    expect(checklistProgress({ items: [] })).toBeNull();
  });
});

describe('dueState (overdue, today, tomorrow)', () => {
  const today = '2026-12-01';
  it('classifies a due date relative to today', () => {
    expect(dueState({ dueDate: null, completed: false }, today)).toBe('none');
    expect(dueState({ dueDate: '2026-11-30', completed: false }, today)).toBe('overdue');
    expect(dueState({ dueDate: '2026-12-01', completed: false }, today)).toBe('today');
    expect(dueState({ dueDate: '2026-12-02', completed: false }, today)).toBe('tomorrow');
    expect(dueState({ dueDate: '2026-12-09', completed: false }, today)).toBe('upcoming');
  });
  it('a completed note is never overdue', () => {
    expect(dueState({ dueDate: '2026-11-01', completed: true }, today)).toBe('done');
  });
  it('rolls over month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dueState({ dueDate: '2027-01-01', completed: false }, '2026-12-31')).toBe('tomorrow');
    expect(todayIso(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
});

describe('snippet', () => {
  it('prefers the text, on one line, and shortens long text', () => {
    expect(snippet({ body: 'Line one\n\nLine two', items: [] })).toBe('Line one Line two');
    const long = snippet({ body: 'word '.repeat(80), items: [] }, 40);
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long.endsWith('…')).toBe(true);
  });
  it('falls back to the first open items of a list', () => {
    expect(
      snippet({ body: '', items: [item(1, true), item(2), item(3), item(4), item(5)] }, 140, ', '),
    ).toBe('Item 2, Item 3, Item 4');
  });
});

describe('normalizeText (same folding as the server search)', () => {
  it('ignores case, diacritics, tatweel and alef / yeh / teh marbuta forms', () => {
    expect(normalizeText('أَفْكار')).toBe(normalizeText('افكار'));
    expect(normalizeText('مشتريـات')).toBe(normalizeText('مشتريات'));
    expect(normalizeText('إبرة')).toBe(normalizeText('ابره'));
    expect(normalizeText('HELLO')).toBe('hello');
  });
});

describe('list params', () => {
  it('builds the server query: only what narrows the list, booleans as strings', () => {
    expect(listQuery(DEFAULT_LIST_PARAMS, 1)).toEqual({
      page: 1,
      pageSize: 50,
      view: 'active',
      sort: 'updated',
    });
    expect(
      listQuery(
        { q: '  yarn ', category: 'shopping', view: 'archived', completed: 'done', sort: 'due' },
        2,
      ),
    ).toEqual({
      page: 2,
      pageSize: 50,
      view: 'archived',
      sort: 'due',
      q: 'yarn',
      category: 'shopping',
      completed: 'true',
    });
    expect(listQuery({ ...DEFAULT_LIST_PARAMS, completed: 'open' }, 1).completed).toBe('false');
  });

  it('knows when a list is filtered', () => {
    expect(isFiltered(DEFAULT_LIST_PARAMS)).toBe(false);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, q: 'x' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, category: 'ideas' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, completed: 'open' })).toBe(true);
    expect(isFiltered({ ...DEFAULT_LIST_PARAMS, view: 'archived' })).toBe(false);
  });

  it('matchesParams decides if a note not yet confirmed belongs in the current list', () => {
    const base = note({ title: 'Yarn shopping', category: 'shopping' });
    expect(matchesParams(base, DEFAULT_LIST_PARAMS)).toBe(true);
    expect(matchesParams(base, { ...DEFAULT_LIST_PARAMS, view: 'archived' })).toBe(false);
    expect(matchesParams(base, { ...DEFAULT_LIST_PARAMS, category: 'ideas' })).toBe(false);
    expect(matchesParams(base, { ...DEFAULT_LIST_PARAMS, q: 'YARN' })).toBe(true);
    expect(matchesParams(base, { ...DEFAULT_LIST_PARAMS, q: 'zzz' })).toBe(false);
    expect(matchesParams(base, { ...DEFAULT_LIST_PARAMS, completed: 'done' })).toBe(false);
    expect(
      matchesParams(note({ archivedAt: '2026-12-01T00:00:00.000Z' }), {
        ...DEFAULT_LIST_PARAMS,
        view: 'archived',
      }),
    ).toBe(true);
  });
});

describe('type handling', () => {
  it('starts each type in its usual category', () => {
    expect(emptyFields('delivery').category).toBe('deliveries');
    expect(emptyFields('shopping').category).toBe('shopping');
    expect(emptyFields('checklist').category).toBe('general');
  });

  it('retype keeps what still applies and drops what the contract would reject', () => {
    const shopping = {
      ...emptyFields('shopping'),
      items: [item(1, false, '2 skeins')],
    };
    expect(retype(shopping, 'checklist').items[0]?.quantity).toBeNull();
    expect(retype(shopping, 'note').items).toEqual([]);
    const delivery = { ...emptyFields('delivery'), customerName: 'Sara' };
    expect(retype(delivery, 'note').customerName).toBeNull();
    expect(retype(delivery, 'delivery').customerName).toBe('Sara');
  });

  it('moveItem reorders by one place and ignores moves past the ends', () => {
    const items = [item(1), item(2), item(3)];
    expect(moveItem(items, 1, -1).map((i) => i.text)).toEqual(['Item 2', 'Item 1', 'Item 3']);
    expect(moveItem(items, 1, 1).map((i) => i.text)).toEqual(['Item 1', 'Item 3', 'Item 2']);
    expect(moveItem(items, 0, -1).map((i) => i.text)).toEqual(['Item 1', 'Item 2', 'Item 3']);
    expect(moveItem(items, 2, 1).map((i) => i.text)).toEqual(['Item 1', 'Item 2', 'Item 3']);
  });
});
