import type {
  ChecklistItem,
  NotebookCategory,
  NotebookColor,
  NotebookNote,
  NotebookNoteType,
} from '@amigurumi/contracts';
import { uuidv7 } from '../../reader/lib/uuid.ts';

/** Page size of the notebook list (the contract allows up to 100). */
export const NOTEBOOK_PAGE_SIZE = 50;

/** Field limits of the contract (`packages/contracts/src/notebook.ts`), repeated for `maxlength` and counters. */
export const NOTEBOOK_LIMITS = {
  title: 120,
  body: 10_000,
  items: 100,
  itemText: 200,
  quantity: 40,
  customerName: 80,
} as const;

export const NOTE_TYPES: readonly NotebookNoteType[] = [
  'note',
  'checklist',
  'delivery',
  'shopping',
];
export const NOTE_COLORS: readonly NotebookColor[] = [
  'default',
  'yellow',
  'pink',
  'green',
  'blue',
  'lilac',
];

/** The fields a reader edits. Everything else on a note belongs to the server. */
export type NoteFields = Pick<
  NotebookNote,
  | 'type'
  | 'title'
  | 'body'
  | 'items'
  | 'customerName'
  | 'category'
  | 'color'
  | 'pinned'
  | 'dueDate'
  | 'reminder'
  | 'completed'
>;
export type NoteChanges = Partial<NoteFields>;

export function fieldsOf(note: NoteFields): NoteFields {
  return {
    type: note.type,
    title: note.title,
    body: note.body,
    items: note.items.map((item) => ({ ...item })),
    customerName: note.customerName,
    category: note.category,
    color: note.color,
    pinned: note.pinned,
    dueDate: note.dueDate,
    reminder: note.reminder ? { ...note.reminder } : null,
    completed: note.completed,
  };
}

const DEFAULT_CATEGORY: Record<NotebookNoteType, NotebookCategory> = {
  note: 'general',
  checklist: 'general',
  delivery: 'deliveries',
  shopping: 'shopping',
};

/** A blank note of the chosen type, with the category that usually goes with it. */
export function emptyFields(type: NotebookNoteType): NoteFields {
  return {
    type,
    title: '',
    body: '',
    items: [],
    customerName: null,
    category: DEFAULT_CATEGORY[type],
    color: 'default',
    pinned: false,
    dueDate: null,
    reminder: null,
    completed: false,
  };
}

export const isListType = (type: NotebookNoteType): boolean =>
  type === 'checklist' || type === 'shopping';

/**
 * Changing the type keeps what still applies: lists lose nothing, other types drop items, quantities and the customer
 * name (`checkNotebookNoteRules` would reject them anyway).
 */
export function retype(fields: NoteFields, type: NotebookNoteType): NoteFields {
  const items = isListType(type)
    ? fields.items.map((item) => (type === 'shopping' ? item : { ...item, quantity: null }))
    : [];
  return {
    ...fields,
    type,
    items,
    customerName: type === 'delivery' ? fields.customerName : null,
  };
}

export function newItem(text = ''): ChecklistItem {
  return { id: uuidv7(), text, done: false, quantity: null };
}

/** Moves an item by `delta` places (returns the same array when it cannot move). */
export function moveItem(
  items: readonly ChecklistItem[],
  index: number,
  delta: -1 | 1,
): ChecklistItem[] {
  const target = index + delta;
  const moved = items[index];
  if (!moved || target < 0 || target >= items.length) return [...items];
  const next = [...items];
  next.splice(index, 1);
  next.splice(target, 0, moved);
  return next;
}

export interface Progress {
  done: number;
  total: number;
  ratio: number;
}

/** Checklist progress, or `null` for a note without items. */
export function checklistProgress(note: Pick<NotebookNote, 'items'>): Progress | null {
  const total = note.items.length;
  if (total === 0) return null;
  const done = note.items.filter((item) => item.done).length;
  return { done, total, ratio: done / total };
}

/** Local calendar date as `YYYY-MM-DD`. */
export function todayIso(now: Date = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${month}-${day}`;
}

export function addDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  return todayIso(new Date(y ?? 1970, (m ?? 1) - 1, (d ?? 1) + days));
}

export type DueState = 'none' | 'done' | 'overdue' | 'today' | 'tomorrow' | 'upcoming';

/** How a due date reads on a card. A completed note is never overdue. */
export function dueState(
  note: Pick<NotebookNote, 'dueDate' | 'completed'>,
  today: string,
): DueState {
  if (note.dueDate === null) return 'none';
  if (note.completed) return 'done';
  if (note.dueDate < today) return 'overdue';
  if (note.dueDate === today) return 'today';
  if (note.dueDate === addDays(today, 1)) return 'tomorrow';
  return 'upcoming';
}

/** A short preview for a card: the first lines of text, or the first open items of a list. */
export function snippet(
  note: Pick<NotebookNote, 'body' | 'items'>,
  maxLength = 140,
  joiner = ' · ',
): string {
  const text = note.body.trim().replace(/\s*\n+\s*/gu, ' ');
  const open = note.items.filter((item) => !item.done).map((item) => item.text);
  const source = text || open.slice(0, 3).join(joiner);
  return source.length > maxLength ? `${source.slice(0, maxLength - 1).trimEnd()}…` : source;
}

/** Same folding as the server search: diacritics, tatweel, alef and yeh forms, case. */
export function normalizeText(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/ة/gu, 'ه')
    .toLowerCase();
}

export type CompletedFilter = 'all' | 'open' | 'done';
export type NotebookSort = 'updated' | 'created' | 'due';
export type NotebookView = 'active' | 'archived';

/** What the list screen asks the server for. */
export interface ListParams {
  q: string;
  category: NotebookCategory | null;
  view: NotebookView;
  completed: CompletedFilter;
  sort: NotebookSort;
}

export const DEFAULT_LIST_PARAMS: ListParams = {
  q: '',
  category: null,
  view: 'active',
  completed: 'all',
  sort: 'updated',
};

/** True when anything narrows the list (search, category or status). */
export function isFiltered(params: ListParams): boolean {
  return params.q.trim() !== '' || params.category !== null || params.completed !== 'all';
}

/** Does a locally held note belong in the list for these params? Used for notes the server has not confirmed yet. */
export function matchesParams(note: NotebookNote, params: ListParams): boolean {
  if ((params.view === 'archived') !== (note.archivedAt !== null)) return false;
  if (params.category !== null && note.category !== params.category) return false;
  if (params.completed === 'done' && !note.completed) return false;
  if (params.completed === 'open' && note.completed) return false;
  const needle = normalizeText(params.q.trim());
  if (needle === '') return true;
  const haystack = normalizeText(
    [note.title, note.body, note.customerName ?? '', ...note.items.map((i) => i.text)].join('\n'),
  );
  return haystack.includes(needle);
}

/** Query for `listNotebookNotes` (booleans travel as strings, like on the wire). */
export function listQuery(params: ListParams, page: number) {
  const q = params.q.trim();
  return {
    page,
    pageSize: NOTEBOOK_PAGE_SIZE,
    view: params.view,
    sort: params.sort,
    ...(q ? { q } : {}),
    ...(params.category ? { category: params.category } : {}),
    ...(params.completed === 'all'
      ? {}
      : { completed: params.completed === 'done' ? 'true' : 'false' }),
  };
}
