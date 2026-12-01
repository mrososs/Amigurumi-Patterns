import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { SQLiteSyncDialect } from 'drizzle-orm/sqlite-core';
import { notebookItems, notebookNotes } from '@amigurumi/database';
import {
  checkNotebookNoteRules,
  type ChecklistItem,
  type NotebookNote,
  type NotebookSummary,
} from '@amigurumi/contracts';
import { requireUser, type HandlerMap } from '../routes/define.ts';
import type { Db } from '../db/client.ts';
import { localClock } from '../services/reminders.ts';
import { ApiException, conflict, notFound, validationFailed } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';
import { normalizeSearch } from '../utils/text.ts';

/**
 * MY NOTEBOOK: standalone private notes (contract update 3, docs/integration/NOTEBOOK.md).
 *
 * PRIVACY: every query is scoped by the signed-in reader's id; foreign ids are 404. Nothing here is reachable from an
 * administrator route and note text is never logged (the request log records method, path and status only).
 *
 * Atomicity: D1 has no interactive transactions, so each write is ONE `db.batch` (atomic). Statements that follow the
 * note update are guarded by `exists (note with the new updated_at)`, so a request that lost an optimistic-concurrency
 * race changes nothing at all.
 */

type NoteRow = typeof notebookNotes.$inferSelect;
type ItemRow = typeof notebookItems.$inferSelect;
type Fields = Pick<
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

/** A drizzle query builder or a raw `sql` fragment, run as one statement of an atomic D1 batch. */
type Statement = SQL | { toSQL(): { sql: string; params: unknown[] } };
const dialect = new SQLiteSyncDialect();

/**
 * D1 runs a batch atomically (all statements or none). Raw guarded statements and `RETURNING` builders are mixed, so the
 * batch is sent through the underlying D1 client.
 */
function batch(db: Db, statements: Statement[]): Promise<D1Result[]> {
  const prepared = statements.map((statement) => {
    const { sql: text, params } =
      'toSQL' in statement ? statement.toSQL() : dialect.sqlToQuery(statement);
    return db.$client.prepare(text).bind(...params);
  });
  return db.$client.batch(prepared);
}

const ITEMS_PER_INSERT = 14; // D1 allows 100 bound parameters per statement (6 per row + 2 for the guard)

/** ISO timestamp with microsecond precision: unique enough that two concurrent writes never share a value. */
function stamp(): string {
  const base = nowIso(); // ...hh:mm:ss.mmmZ
  const micro = String(Math.floor(Math.random() * 1000)).padStart(3, '0');
  return `${base.slice(0, -1)}${micro}Z`;
}

const toNote = (row: NoteRow, items: ItemRow[]): NotebookNote => ({
  id: row.id,
  type: row.type,
  title: row.title,
  body: row.body,
  items: [...items]
    .sort((a, b) => a.position - b.position)
    .map((i) => ({ id: i.id, text: i.text, done: i.done, quantity: i.quantity })),
  customerName: row.customerName,
  category: row.category,
  color: row.color,
  pinned: row.pinned,
  dueDate: row.dueDate,
  reminder:
    row.reminderDate && row.reminderTime && row.reminderTz
      ? { date: row.reminderDate, time: row.reminderTime, timezone: row.reminderTz }
      : null,
  completed: row.completed,
  completedAt: row.completedAt,
  archivedAt: row.archivedAt,
  createdAt: row.createdAt,
  updatedAt: row.updatedAt,
});

async function loadNote(db: Db, userId: string, id: string): Promise<NotebookNote | null> {
  const [row] = await db
    .select()
    .from(notebookNotes)
    .where(and(eq(notebookNotes.id, id), eq(notebookNotes.userId, userId)))
    .limit(1);
  if (!row) return null;
  const items = await db.select().from(notebookItems).where(eq(notebookItems.noteId, id));
  return toNote(row, items);
}

const searchTextOf = (n: Pick<Fields, 'title' | 'body' | 'items' | 'customerName'>): string =>
  normalizeSearch(
    [n.title, n.body, n.customerName ?? '', ...n.items.map((i) => i.text)].join(' \n '),
  );

/** Title of the mirrored reminder: the note title, else its first line, else the first item. */
function reminderTitle(n: Pick<Fields, 'title' | 'body' | 'items'>): string {
  const firstLine = n.body.split('\n').find((l) => l.trim().length > 0) ?? '';
  return (n.title.trim() || firstLine.trim() || n.items[0]?.text || 'Notebook').slice(0, 120);
}

/** True while the reminder's local date and time are still ahead. Unknown time zones count as "not in the future". */
function reminderIsFuture(reminder: NonNullable<Fields['reminder']>): boolean {
  const clock = localClock(new Date(), reminder.timezone);
  if (!clock) return false;
  const hh = String(Math.floor(clock.minutes / 60)).padStart(2, '0');
  const mm = String(clock.minutes % 60).padStart(2, '0');
  return `${reminder.date}T${reminder.time}` > `${clock.date}T${hh}:${mm}`;
}

const guard = (noteId: string, updatedAt: string): SQL =>
  sql`exists (select 1 from notebook_notes where id = ${noteId} and updated_at = ${updatedAt})`;

/** Item inserts, guarded so they only happen when the note write in the same batch took effect. */
function itemStatements(noteId: string, updatedAt: string, items: readonly ChecklistItem[]) {
  const statements = [];
  for (let i = 0; i < items.length; i += ITEMS_PER_INSERT) {
    const chunk = items.slice(i, i + ITEMS_PER_INSERT);
    const tuples = sql.join(
      chunk.map(
        (item, k) =>
          sql`(${item.id}, ${noteId}, ${i + k}, ${item.text}, ${item.done ? 1 : 0}, ${item.quantity})`,
      ),
      sql`, `,
    );
    statements.push(
      sql`insert into notebook_items (id, note_id, position, text, done, quantity)
            select column1, column2, column3, column4, column5, column6 from (values ${tuples})
            where ${guard(noteId, updatedAt)}`,
    );
  }
  return statements;
}

/** Mirrors the note's reminder into the `reminders` table (same id as the note); removes it when there is none. */
function reminderStatement(
  userId: string,
  noteId: string,
  updatedAt: string,
  note: Pick<Fields, 'title' | 'body' | 'items' | 'reminder' | 'completed'>,
  archived: boolean,
) {
  const g = guard(noteId, updatedAt);
  if (!note.reminder) {
    return sql`delete from reminders where notebook_note_id = ${noteId} and ${g}`;
  }
  const enabled = !archived && !note.completed && reminderIsFuture(note.reminder) ? 1 : 0;
  return sql`insert into reminders (id, user_id, pattern_id, title, time, repeat, weekdays_json, date, timezone, enabled, notebook_note_id, created_at)
        select ${noteId}, ${userId}, null, ${reminderTitle(note)}, ${note.reminder.time}, 'once', '[]', ${note.reminder.date},
               ${note.reminder.timezone}, ${enabled}, ${noteId}, ${updatedAt}
        where ${g}
        on conflict(id) do update set title = excluded.title, time = excluded.time, date = excluded.date,
          timezone = excluded.timezone, enabled = excluded.enabled
          where reminders.notebook_note_id = excluded.notebook_note_id`;
}

function ruleFailure(note: Fields): ApiException | null {
  const issues = checkNotebookNoteRules(note);
  return issues.length > 0 ? validationFailed('The note breaks a notebook rule', issues) : null;
}

const escapeLike = (s: string) => s.replace(/[\\%_]/g, (m) => `\\${m}`);

export const notebookHandlers: HandlerMap = {
  async listNotebookNotes({ db, user, query }) {
    const { userId } = requireUser({ user });
    const conditions: (SQL | undefined)[] = [
      eq(notebookNotes.userId, userId),
      query.view === 'archived'
        ? sql`${notebookNotes.archivedAt} is not null`
        : sql`${notebookNotes.archivedAt} is null`,
      query.category ? eq(notebookNotes.category, query.category) : undefined,
      query.type ? eq(notebookNotes.type, query.type) : undefined,
      query.completed !== undefined ? eq(notebookNotes.completed, query.completed) : undefined,
      query.pinned !== undefined ? eq(notebookNotes.pinned, query.pinned) : undefined,
    ];
    const q = query.q ? normalizeSearch(query.q) : '';
    if (q) {
      conditions.push(sql`${notebookNotes.searchText} like ${`%${escapeLike(q)}%`} escape '\\'`);
    }
    const where = and(...conditions);
    const order =
      query.sort === 'created'
        ? [desc(notebookNotes.createdAt)]
        : query.sort === 'due'
          ? [
              asc(sql`(${notebookNotes.dueDate} is null)`),
              asc(notebookNotes.dueDate),
              desc(notebookNotes.updatedAt),
            ]
          : [desc(notebookNotes.updatedAt)];

    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(notebookNotes)
      .where(where);
    const rows = await db
      .select()
      .from(notebookNotes)
      .where(where)
      .orderBy(desc(notebookNotes.pinned), ...order)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const items =
      rows.length === 0
        ? []
        : await db
            .select()
            .from(notebookItems)
            .where(
              inArray(
                notebookItems.noteId,
                rows.map((r) => r.id),
              ),
            );
    const total = Number(count?.n ?? 0);
    return {
      items: rows.map((r) =>
        toNote(
          r,
          items.filter((i) => i.noteId === r.id),
        ),
      ),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  /** Counts: `active`/`archived` are note counts; `pinned`, `completed` and `byCategory` count ACTIVE notes. */
  async getNotebookSummary({ db, user }) {
    const { userId } = requireUser({ user });
    const rows = await db
      .select({
        category: notebookNotes.category,
        archived: sql<number>`(${notebookNotes.archivedAt} is not null)`,
        n: sql<number>`count(*)`,
        pinned: sql<number>`sum(${notebookNotes.pinned})`,
        completed: sql<number>`sum(${notebookNotes.completed})`,
      })
      .from(notebookNotes)
      .where(eq(notebookNotes.userId, userId))
      .groupBy(notebookNotes.category, sql`(${notebookNotes.archivedAt} is not null)`);
    const summary: NotebookSummary = {
      active: 0,
      archived: 0,
      pinned: 0,
      completed: 0,
      byCategory: { general: 0, orders: 0, deliveries: 0, shopping: 0, tools: 0, ideas: 0 },
    };
    for (const r of rows) {
      const n = Number(r.n);
      if (Number(r.archived) === 1) summary.archived += n;
      else {
        summary.active += n;
        summary.pinned += Number(r.pinned);
        summary.completed += Number(r.completed);
        summary.byCategory[r.category] += n;
      }
    }
    return summary;
  },

  async getNotebookNote({ db, user, params }) {
    const { userId } = requireUser({ user });
    const note = await loadNote(db, userId, params.id);
    if (!note) throw notFound('Note');
    return note;
  },

  async createNotebookNote({ c, db, user, body }) {
    const { userId } = requireUser({ user });
    const id = body.id ?? uuidv7();
    const existing = await loadNote(db, userId, id);
    if (existing) {
      c.set('successStatus', 200); // idempotent replay of an offline create
      return existing;
    }
    const failure = ruleFailure(body);
    if (failure) throw failure;

    const now = stamp();
    const completed = body.completed;
    try {
      await batch(db, [
        db.insert(notebookNotes).values({
          id,
          userId,
          type: body.type,
          title: body.title,
          body: body.body,
          customerName: body.customerName,
          category: body.category,
          color: body.color,
          pinned: body.pinned,
          dueDate: body.dueDate,
          reminderDate: body.reminder?.date ?? null,
          reminderTime: body.reminder?.time ?? null,
          reminderTz: body.reminder?.timezone ?? null,
          completed,
          completedAt: completed ? now : null,
          archivedAt: null,
          searchText: searchTextOf(body),
          createdAt: now,
          updatedAt: now,
        }),
        ...itemStatements(id, now, body.items),
        reminderStatement(userId, id, now, body, false),
      ]);
    } catch (error) {
      // Lost a race with the same client id (a retry): answer with what is stored, or refuse a foreign id.
      const stored = await loadNote(db, userId, id);
      if (stored) {
        c.set('successStatus', 200);
        return stored;
      }
      if (/UNIQUE|constraint/i.test(String(error)))
        throw conflict('That note id is already in use');
      throw error;
    }
    const created = await loadNote(db, userId, id);
    if (!created) throw new Error('note vanished after insert');
    c.set('successStatus', 201);
    return created;
  },

  async updateNotebookNote({ db, user, params, body }) {
    const { userId } = requireUser({ user });
    const { expectedUpdatedAt, ...changes } = body;
    const current = await loadNote(db, userId, params.id);
    if (!current) throw notFound('Note');
    const conflictError = () =>
      new ApiException('revision_conflict', 'The note was changed somewhere else', {
        details: [{ path: 'updatedAt', message: current.updatedAt }],
      });
    if (current.updatedAt !== expectedUpdatedAt) throw conflictError();
    const merged: Fields = {
      type: changes.type ?? current.type,
      title: changes.title ?? current.title,
      body: changes.body ?? current.body,
      items: changes.items ?? current.items,
      customerName:
        changes.customerName !== undefined ? changes.customerName : current.customerName,
      category: changes.category ?? current.category,
      color: changes.color ?? current.color,
      pinned: changes.pinned ?? current.pinned,
      dueDate: changes.dueDate !== undefined ? changes.dueDate : current.dueDate,
      reminder: changes.reminder !== undefined ? changes.reminder : current.reminder,
      completed: changes.completed ?? current.completed,
    };
    const failure = ruleFailure(merged);
    if (failure) throw failure;

    const now = stamp();
    const completedAt =
      merged.completed === current.completed ? current.completedAt : merged.completed ? now : null;
    const results = await batch(db, [
      db
        .update(notebookNotes)
        .set({
          type: merged.type,
          title: merged.title,
          body: merged.body,
          customerName: merged.customerName,
          category: merged.category,
          color: merged.color,
          pinned: merged.pinned,
          dueDate: merged.dueDate,
          reminderDate: merged.reminder?.date ?? null,
          reminderTime: merged.reminder?.time ?? null,
          reminderTz: merged.reminder?.timezone ?? null,
          completed: merged.completed,
          completedAt,
          searchText: searchTextOf(merged),
          updatedAt: now,
        })
        .where(
          and(
            eq(notebookNotes.id, current.id),
            eq(notebookNotes.userId, userId),
            eq(notebookNotes.updatedAt, expectedUpdatedAt),
          ),
        )
        .returning({ id: notebookNotes.id }),
      ...(changes.items
        ? [
            sql`delete from notebook_items where note_id = ${current.id} and ${guard(current.id, now)}`,
            ...itemStatements(current.id, now, merged.items),
          ]
        : []),
      reminderStatement(userId, current.id, now, merged, current.archivedAt !== null),
    ]);
    if ((results[0]?.results.length ?? 0) === 0) {
      // Someone else won between our read and our write; nothing was changed (every later statement is guarded).
      throw conflictError();
    }
    const updated = await loadNote(db, userId, current.id);
    if (!updated) throw notFound('Note');
    return updated;
  },

  async archiveNotebookNote({ db, user, params }) {
    return setArchived(db, requireUser({ user }).userId, params.id, true);
  },

  async restoreNotebookNote({ db, user, params }) {
    return setArchived(db, requireUser({ user }).userId, params.id, false);
  },

  async deleteNotebookNote({ db, user, params }) {
    const { userId } = requireUser({ user });
    const results = await batch(db, [
      // The linked reminder goes first (its foreign key points at the note); both statements are owner-scoped.
      sql`delete from reminders where notebook_note_id = ${params.id} and user_id = ${userId}`,
      db
        .delete(notebookNotes)
        .where(and(eq(notebookNotes.id, params.id), eq(notebookNotes.userId, userId)))
        .returning({ id: notebookNotes.id }),
    ]);
    if ((results[1]?.results.length ?? 0) === 0) throw notFound('Note');
    return { ok: true as const };
  },
};

async function setArchived(
  db: Db,
  userId: string,
  id: string,
  archived: boolean,
): Promise<NotebookNote> {
  const current = await loadNote(db, userId, id);
  if (!current) throw notFound('Note');
  if ((current.archivedAt !== null) === archived) return current; // already in that state
  const now = stamp();
  const enabled =
    !archived && !current.completed && current.reminder && reminderIsFuture(current.reminder)
      ? 1
      : 0;
  const results = await batch(db, [
    db
      .update(notebookNotes)
      .set({ archivedAt: archived ? now : null, updatedAt: now })
      .where(
        and(
          eq(notebookNotes.id, id),
          eq(notebookNotes.userId, userId),
          eq(notebookNotes.updatedAt, current.updatedAt),
        ),
      )
      .returning({ id: notebookNotes.id }),
    sql`update reminders set enabled = ${archived ? 0 : enabled} where notebook_note_id = ${id} and ${guard(id, now)}`,
  ]);
  if ((results[0]?.results.length ?? 0) === 0) {
    // changed concurrently: report the stored state instead of failing a harmless idempotent action
    const latest = await loadNote(db, userId, id);
    if (!latest) throw notFound('Note');
    return latest;
  }
  const updated = await loadNote(db, userId, id);
  if (!updated) throw notFound('Note');
  return updated;
}
