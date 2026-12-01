import {
  checkNotebookNoteRules,
  NOTEBOOK_CATEGORIES,
  type NotebookNote,
  type NotebookSummary,
} from '@amigurumi/contracts';
import type { MockDb, Owned } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withUser, withoutOwner } from './util.ts';
import { normalizeSearch } from './views.ts';

/**
 * MY NOTEBOOK mock (contract update 3). In-memory only: NOT live persistence. It follows `docs/integration/NOTEBOOK.md`
 * exactly so the UI can be built and tested before the Worker exists. Everything is filtered by the token's user id.
 */

type StoredNote = Owned<NotebookNote>;

const ownNote = (db: MockDb, userId: string, id: string): StoredNote | undefined =>
  db.notebookNotes.find((n) => n.id === id && n.userId === userId);

/** Title of the mirrored reminder: the note title, else its first line, else the first item. */
function reminderTitle(note: NotebookNote): string {
  const firstLine = note.body.split('\n').find((l) => l.trim().length > 0);
  const text = note.title.trim() || firstLine?.trim() || note.items[0]?.text.trim() || 'Note';
  return text.slice(0, 120);
}

/** The mock reads the wall-clock date and time as UTC. Close enough for "still in the future" in a prototype. */
function reminderIsFuture(reminder: NonNullable<NotebookNote['reminder']>, now: Date): boolean {
  return Date.parse(`${reminder.date}T${reminder.time}:00Z`) > now.getTime();
}

/**
 * Mirrors the note's reminder into the ONE existing `reminders` list (`repeat: 'once'`, `notebookNoteId` set).
 * Archived and completed notes pause it, a past time never fires, deleting the reminder from the note removes the row.
 */
export function syncNotebookReminder(db: MockDb, note: StoredNote, now: Date): void {
  const index = db.reminders.findIndex((r) => r.notebookNoteId === note.id);
  const reminder = note.reminder;
  if (!reminder) {
    if (index >= 0) db.reminders.splice(index, 1);
    return;
  }
  const enabled = note.archivedAt === null && !note.completed && reminderIsFuture(reminder, now);
  const fields = {
    patternId: null,
    title: reminderTitle(note),
    time: reminder.time,
    repeat: 'once' as const,
    weekdays: [],
    date: reminder.date,
    timezone: reminder.timezone,
    enabled,
    notebookNoteId: note.id,
  };
  const existing = db.reminders[index];
  if (existing) Object.assign(existing, fields);
  else {
    db.reminders.push({
      id: db.nextId(),
      userId: note.userId,
      createdAt: now.toISOString(),
      ...fields,
    });
  }
}

function searchHaystack(note: NotebookNote): string {
  return normalizeSearch(
    [note.title, note.body, note.customerName ?? '', ...note.items.map((i) => i.text)].join('\n'),
  );
}

const byUpdated = (a: NotebookNote, b: NotebookNote): number =>
  b.updatedAt.localeCompare(a.updatedAt);

/** A strictly newer timestamp than `previous`, so optimistic concurrency can always tell versions apart. */
function nextStamp(previous: string, now: Date): string {
  const stamp = now.toISOString();
  return stamp > previous ? stamp : new Date(Date.parse(previous) + 1).toISOString();
}

function summarise(notes: readonly StoredNote[]): NotebookSummary {
  const active = notes.filter((n) => n.archivedAt === null);
  const byCategory = Object.fromEntries(
    NOTEBOOK_CATEGORIES.map((c) => [c, active.filter((n) => n.category === c).length]),
  ) as NotebookSummary['byCategory'];
  return {
    active: active.length,
    archived: notes.length - active.length,
    // Pinned, completed and per-category counts describe the active notebook (archived notes are a separate bucket).
    pinned: active.filter((n) => n.pinned).length,
    completed: active.filter((n) => n.completed).length,
    byCategory,
  };
}

function setArchived(db: MockDb, note: StoredNote, archived: boolean, now: Date): NotebookNote {
  if ((note.archivedAt !== null) !== archived) {
    note.archivedAt = archived ? now.toISOString() : null;
    note.updatedAt = nextStamp(note.updatedAt, now);
    syncNotebookReminder(db, note, now);
  }
  return withoutOwner(note);
}

export const notebookHandlers: HandlerGroup<
  | 'listNotebookNotes'
  | 'getNotebookSummary'
  | 'getNotebookNote'
  | 'createNotebookNote'
  | 'updateNotebookNote'
  | 'archiveNotebookNote'
  | 'restoreNotebookNote'
  | 'deleteNotebookNote'
> = {
  listNotebookNotes: withUser(({ db, input }, me) => {
    const q = input.query;
    const needle = q.q ? normalizeSearch(q.q) : '';
    const rows = db.notebookNotes
      .filter((n) => n.userId === me.userId)
      .filter((n) => (q.view === 'archived') === (n.archivedAt !== null))
      .filter((n) => !q.category || n.category === q.category)
      .filter((n) => !q.type || n.type === q.type)
      .filter((n) => q.completed === undefined || n.completed === q.completed)
      .filter((n) => q.pinned === undefined || n.pinned === q.pinned)
      .filter((n) => needle === '' || searchHaystack(n).includes(needle))
      .sort((a, b) => {
        if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
        if (q.sort === 'created') return b.createdAt.localeCompare(a.createdAt);
        if (q.sort === 'due') {
          if (a.dueDate !== b.dueDate) {
            if (a.dueDate === null) return 1;
            if (b.dueDate === null) return -1;
            return a.dueDate.localeCompare(b.dueDate);
          }
        }
        return byUpdated(a, b);
      })
      .map(withoutOwner);
    return ok(paginate(rows, q.page, q.pageSize));
  }),

  getNotebookSummary: withUser(({ db }, me) =>
    ok(summarise(db.notebookNotes.filter((n) => n.userId === me.userId))),
  ),

  getNotebookNote: withUser(({ db, input }, me) => {
    const note = ownNote(db, me.userId, input.params.id);
    return note ? ok(withoutOwner(note)) : notFound('Note');
  }),

  createNotebookNote: withUser(({ db, input, now }, me) => {
    // The request schema already ran `checkNotebookNoteRules`, so a 400 with `details[].path` never reaches here.
    const { id: requested, ...fields } = input.body;
    const id = requested ?? db.nextId();
    const existing = db.notebookNotes.find((n) => n.id === id);
    if (existing) {
      // Idempotent replay for the same reader; another reader's id is never revealed or reused.
      if (existing.userId === me.userId) return ok(withoutOwner(existing), 200);
      return fail('conflict', 'This id is already in use');
    }
    const stamp = now.toISOString();
    const note: StoredNote = {
      id,
      userId: me.userId,
      ...fields,
      completedAt: fields.completed ? stamp : null,
      archivedAt: null,
      createdAt: stamp,
      updatedAt: stamp,
    };
    db.notebookNotes.push(note);
    syncNotebookReminder(db, note, now);
    return ok(withoutOwner(note), 201);
  }),

  updateNotebookNote: withUser(({ db, input, now }, me) => {
    const note = ownNote(db, me.userId, input.params.id);
    if (!note) return notFound('Note');
    const { expectedUpdatedAt, ...changes } = input.body;
    if (expectedUpdatedAt !== note.updatedAt) {
      return fail('revision_conflict', 'The note was changed somewhere else', [
        { path: 'expectedUpdatedAt', message: `Current updatedAt is ${note.updatedAt}` },
      ]);
    }
    const defined = Object.fromEntries(
      Object.entries(changes).filter(([, value]: [string, unknown]) => value !== undefined),
    );
    const merged: NotebookNote = { ...withoutOwner(note), ...defined };
    const issues = checkNotebookNoteRules(merged);
    if (issues.length > 0) return fail('validation_failed', 'Invalid note', issues);

    if (merged.completed !== note.completed) {
      merged.completedAt = merged.completed ? now.toISOString() : null;
    }
    merged.updatedAt = nextStamp(note.updatedAt, now);
    Object.assign(note, merged);
    syncNotebookReminder(db, note, now);
    return ok(withoutOwner(note));
  }),

  archiveNotebookNote: withUser(({ db, input, now }, me) => {
    const note = ownNote(db, me.userId, input.params.id);
    return note ? ok(setArchived(db, note, true, now)) : notFound('Note');
  }),

  restoreNotebookNote: withUser(({ db, input, now }, me) => {
    const note = ownNote(db, me.userId, input.params.id);
    return note ? ok(setArchived(db, note, false, now)) : notFound('Note');
  }),

  deleteNotebookNote: withUser(({ db, input }, me) => {
    const index = db.notebookNotes.findIndex(
      (n) => n.id === input.params.id && n.userId === me.userId,
    );
    const note = db.notebookNotes[index];
    if (!note) return notFound('Note');
    db.notebookNotes.splice(index, 1);
    // The linked reminder goes with the note.
    db.reminders = db.reminders.filter((r) => r.notebookNoteId !== note.id);
    return ok({ ok: true });
  }),
};
