import { and, desc, eq, sql, type SQL } from 'drizzle-orm';
import {
  favorites,
  highlights,
  patterns,
  readingPreferences,
  readingProgress,
  reminders,
  stickyNotes,
} from '@amigurumi/database';
import type { Anchor } from '@amigurumi/article-schema';
import type { Highlight, Reminder, StickyNote } from '@amigurumi/contracts';
import { DEFAULT_READING_PREFERENCES } from '@amigurumi/contracts';
import { requireUser, type HandlerMap } from '../routes/define.ts';
import { getPublished, mediaBaseUrl, PUBLISHED, toSummaries } from '../services/patterns.ts';
import type { Db } from '../db/client.ts';
import { ApiException, conflict, notFound } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

/**
 * PRIVACY / OWNERSHIP: every query in this file is scoped with `eq(<table>.userId, userId)` where `userId` comes from the
 * verified session (`requireUser`), never from the request. A foreign id is indistinguishable from a missing one (404).
 */
const MAX_ANNOTATIONS_PER_PATTERN = 500;
const MAX_REMINDERS = 50;
const EPOCH = '1970-01-01T00:00:00.000Z';

const toHighlight = (r: typeof highlights.$inferSelect): Highlight => ({
  id: r.id,
  patternId: r.patternId,
  anchor: JSON.parse(r.anchorJson) as Anchor,
  color: r.color,
  createdAt: r.createdAt,
});

const toNote = (r: typeof stickyNotes.$inferSelect): StickyNote => ({
  id: r.id,
  patternId: r.patternId,
  anchor: JSON.parse(r.anchorJson) as Anchor,
  body: r.body,
  color: r.color,
  createdAt: r.createdAt,
  updatedAt: r.updatedAt,
});

const toReminder = (r: typeof reminders.$inferSelect): Reminder => ({
  id: r.id,
  patternId: r.patternId,
  title: r.title,
  time: r.time,
  repeat: r.repeat,
  weekdays: JSON.parse(r.weekdaysJson) as number[],
  date: r.date,
  timezone: r.timezone,
  enabled: r.enabled,
  createdAt: r.createdAt,
  ...(r.notebookNoteId ? { notebookNoteId: r.notebookNoteId } : {}),
});

/** Reminders that mirror a notebook note are managed only through the note. */
async function assertNotLinked(db: Db, userId: string, id: string): Promise<void> {
  const [row] = await db
    .select({ link: reminders.notebookNoteId })
    .from(reminders)
    .where(and(eq(reminders.id, id), eq(reminders.userId, userId)))
    .limit(1);
  if (row?.link) throw conflict('This reminder belongs to a notebook note. Change it in the note');
}

const toProgress = (r: typeof readingProgress.$inferSelect) => ({
  patternId: r.patternId,
  scrollRatio: r.scrollRatio,
  blockId: r.blockId,
  articleRevision: r.articleRevision,
  completedAt: r.completedAt,
  lastReadAt: r.lastReadAt,
});

export const libraryHandlers: HandlerMap = {
  // ── Favorites ──────────────────────────────────────────────────────────
  async listFavorites({ c, db, user, query }) {
    const { userId } = requireUser({ user });
    const where = and(eq(favorites.userId, userId), PUBLISHED);
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(favorites)
      .innerJoin(patterns, eq(patterns.id, favorites.patternId))
      .where(where);
    const rows = await db
      .select({ fav: favorites, pattern: patterns })
      .from(favorites)
      .innerJoin(patterns, eq(patterns.id, favorites.patternId))
      .where(where)
      .orderBy(desc(favorites.createdAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const summaries = await toSummaries(
      db,
      rows.map((r) => r.pattern),
      mediaBaseUrl(c),
    );
    const total = Number(count?.n ?? 0);
    return {
      items: rows.flatMap((r, i) => {
        const pattern = summaries[i];
        return pattern
          ? [{ favorite: { patternId: r.fav.patternId, createdAt: r.fav.createdAt }, pattern }]
          : [];
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async addFavorite({ db, user, params }) {
    const { userId } = requireUser({ user });
    await getPublished(db, params.patternId);
    await db
      .insert(favorites)
      .values({ userId, patternId: params.patternId, createdAt: nowIso() })
      .onConflictDoNothing();
    const [row] = await db
      .select()
      .from(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.patternId, params.patternId)))
      .limit(1);
    if (!row) throw notFound('Favorite');
    return { patternId: row.patternId, createdAt: row.createdAt };
  },

  async removeFavorite({ db, user, params }) {
    const { userId } = requireUser({ user });
    await db
      .delete(favorites)
      .where(and(eq(favorites.userId, userId), eq(favorites.patternId, params.patternId)));
    return { ok: true as const }; // idempotent
  },

  // ── Reading progress ───────────────────────────────────────────────────
  async listProgress({ c, db, user, query }) {
    const { userId } = requireUser({ user });
    const state: SQL[] =
      query.state === 'completed'
        ? [sql`${readingProgress.completedAt} is not null`]
        : query.state === 'in-progress'
          ? [sql`${readingProgress.completedAt} is null`]
          : [];
    const where = and(eq(readingProgress.userId, userId), PUBLISHED, ...state);
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(readingProgress)
      .innerJoin(patterns, eq(patterns.id, readingProgress.patternId))
      .where(where);
    const rows = await db
      .select({ progress: readingProgress, pattern: patterns })
      .from(readingProgress)
      .innerJoin(patterns, eq(patterns.id, readingProgress.patternId))
      .where(where)
      .orderBy(desc(readingProgress.lastReadAt))
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const summaries = await toSummaries(
      db,
      rows.map((r) => r.pattern),
      mediaBaseUrl(c),
    );
    const total = Number(count?.n ?? 0);
    return {
      items: rows.flatMap((r, i) => {
        const pattern = summaries[i];
        return pattern ? [{ progress: toProgress(r.progress), pattern }] : [];
      }),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async getProgress({ db, user, params }) {
    const { userId } = requireUser({ user });
    const [row] = await db
      .select()
      .from(readingProgress)
      .where(
        and(eq(readingProgress.userId, userId), eq(readingProgress.patternId, params.patternId)),
      )
      .limit(1);
    if (!row) throw notFound('Reading progress');
    return toProgress(row);
  },

  async putProgress({ db, user, params, body }) {
    const { userId } = requireUser({ user });
    await getPublished(db, params.patternId);
    const [existing] = await db
      .select()
      .from(readingProgress)
      .where(
        and(eq(readingProgress.userId, userId), eq(readingProgress.patternId, params.patternId)),
      )
      .limit(1);
    const now = nowIso();
    const completedAt =
      body.completed === true
        ? (existing?.completedAt ?? now)
        : body.completed === false
          ? null
          : (existing?.completedAt ?? null);
    const values = {
      scrollRatio: body.scrollRatio,
      blockId: body.blockId,
      articleRevision: body.articleRevision,
      completedAt,
      lastReadAt: now,
    };
    await db
      .insert(readingProgress)
      .values({ userId, patternId: params.patternId, ...values })
      .onConflictDoUpdate({
        target: [readingProgress.userId, readingProgress.patternId],
        set: values,
      });
    if (completedAt !== null && !existing?.completedAt) {
      await db
        .update(patterns)
        .set({ completionCount: sql`${patterns.completionCount} + 1` })
        .where(eq(patterns.id, params.patternId));
    }
    return toProgress({ userId, patternId: params.patternId, ...values });
  },

  // ── Reading preferences ────────────────────────────────────────────────
  async getReadingPreferences({ db, user }) {
    const { userId } = requireUser({ user });
    const [row] = await db
      .select()
      .from(readingPreferences)
      .where(eq(readingPreferences.userId, userId))
      .limit(1);
    return row
      ? {
          theme: row.theme,
          fontSize: row.fontSize,
          lineSpacing: row.lineSpacing,
          updatedAt: row.updatedAt,
        }
      : { ...DEFAULT_READING_PREFERENCES, updatedAt: EPOCH };
  },

  async updateReadingPreferences({ db, user, body }) {
    const { userId } = requireUser({ user });
    const [existing] = await db
      .select()
      .from(readingPreferences)
      .where(eq(readingPreferences.userId, userId))
      .limit(1);
    const next = {
      theme: body.theme ?? existing?.theme ?? DEFAULT_READING_PREFERENCES.theme,
      fontSize: body.fontSize ?? existing?.fontSize ?? DEFAULT_READING_PREFERENCES.fontSize,
      lineSpacing:
        body.lineSpacing ?? existing?.lineSpacing ?? DEFAULT_READING_PREFERENCES.lineSpacing,
      updatedAt: nowIso(),
    };
    await db
      .insert(readingPreferences)
      .values({ userId, ...next })
      .onConflictDoUpdate({ target: readingPreferences.userId, set: next });
    return next;
  },

  // ── Highlights ─────────────────────────────────────────────────────────
  async listHighlights({ db, user, query }) {
    const { userId } = requireUser({ user });
    const rows = await db
      .select()
      .from(highlights)
      .where(
        and(
          eq(highlights.userId, userId),
          query.patternId ? eq(highlights.patternId, query.patternId) : undefined,
        ),
      )
      .orderBy(desc(highlights.createdAt))
      .limit(1000);
    return { items: rows.map(toHighlight) };
  },

  async putHighlight({ db, user, params, body }) {
    const { userId } = requireUser({ user });
    await getPublished(db, body.patternId);
    const [existing] = await db
      .select()
      .from(highlights)
      .where(eq(highlights.id, params.id))
      .limit(1);
    if (existing && existing.userId !== userId) throw notFound('Highlight'); // never reveal another reader's id
    if (!existing) {
      const [n] = await db
        .select({ n: sql<number>`count(*)` })
        .from(highlights)
        .where(and(eq(highlights.userId, userId), eq(highlights.patternId, body.patternId)));
      if (Number(n?.n ?? 0) >= MAX_ANNOTATIONS_PER_PATTERN)
        throw conflict('Too many highlights on this pattern');
    }
    const values = {
      patternId: body.patternId,
      anchorJson: JSON.stringify(body.anchor),
      color: body.color,
    };
    await db
      .insert(highlights)
      .values({ id: params.id, userId, createdAt: nowIso(), ...values })
      .onConflictDoUpdate({
        target: highlights.id,
        set: values,
        setWhere: eq(highlights.userId, userId),
      });
    const [row] = await db
      .select()
      .from(highlights)
      .where(and(eq(highlights.id, params.id), eq(highlights.userId, userId)))
      .limit(1);
    if (!row) throw notFound('Highlight');
    return toHighlight(row);
  },

  async deleteHighlight({ db, user, params }) {
    const { userId } = requireUser({ user });
    const removed = await db
      .delete(highlights)
      .where(and(eq(highlights.id, params.id), eq(highlights.userId, userId)))
      .returning({ id: highlights.id });
    if (removed.length === 0) throw notFound('Highlight');
    return { ok: true as const };
  },

  // ── Sticky notes ───────────────────────────────────────────────────────
  async listStickyNotes({ db, user, query }) {
    const { userId } = requireUser({ user });
    const rows = await db
      .select()
      .from(stickyNotes)
      .where(
        and(
          eq(stickyNotes.userId, userId),
          query.patternId ? eq(stickyNotes.patternId, query.patternId) : undefined,
        ),
      )
      .orderBy(desc(stickyNotes.updatedAt))
      .limit(1000);
    return { items: rows.map(toNote) };
  },

  async putStickyNote({ db, user, params, body }) {
    const { userId } = requireUser({ user });
    await getPublished(db, body.patternId);
    const [existing] = await db
      .select()
      .from(stickyNotes)
      .where(eq(stickyNotes.id, params.id))
      .limit(1);
    if (existing && existing.userId !== userId) throw notFound('Note');
    if (!existing) {
      const [n] = await db
        .select({ n: sql<number>`count(*)` })
        .from(stickyNotes)
        .where(and(eq(stickyNotes.userId, userId), eq(stickyNotes.patternId, body.patternId)));
      if (Number(n?.n ?? 0) >= MAX_ANNOTATIONS_PER_PATTERN)
        throw conflict('Too many notes on this pattern');
    }
    const now = nowIso();
    const values = {
      patternId: body.patternId,
      anchorJson: JSON.stringify(body.anchor),
      body: body.body,
      color: body.color,
      updatedAt: now,
    };
    await db
      .insert(stickyNotes)
      .values({ id: params.id, userId, createdAt: now, ...values })
      .onConflictDoUpdate({
        target: stickyNotes.id,
        set: values,
        setWhere: eq(stickyNotes.userId, userId),
      });
    const [row] = await db
      .select()
      .from(stickyNotes)
      .where(and(eq(stickyNotes.id, params.id), eq(stickyNotes.userId, userId)))
      .limit(1);
    if (!row) throw notFound('Note');
    return toNote(row);
  },

  async deleteStickyNote({ db, user, params }) {
    const { userId } = requireUser({ user });
    const removed = await db
      .delete(stickyNotes)
      .where(and(eq(stickyNotes.id, params.id), eq(stickyNotes.userId, userId)))
      .returning({ id: stickyNotes.id });
    if (removed.length === 0) throw notFound('Note');
    return { ok: true as const };
  },

  // ── Reminders ──────────────────────────────────────────────────────────
  async listReminders({ db, user }) {
    const { userId } = requireUser({ user });
    const rows = await db
      .select()
      .from(reminders)
      .where(eq(reminders.userId, userId))
      .orderBy(desc(reminders.createdAt));
    return { items: rows.map(toReminder) };
  },

  async createReminder({ db, user, body }) {
    const { userId } = requireUser({ user });
    if (body.patternId) await getPublished(db, body.patternId);
    const [n] = await db
      .select({ n: sql<number>`count(*)` })
      .from(reminders)
      .where(eq(reminders.userId, userId));
    if (Number(n?.n ?? 0) >= MAX_REMINDERS)
      throw new ApiException('conflict', 'Too many reminders');
    const [row] = await db
      .insert(reminders)
      .values({
        id: uuidv7(),
        userId,
        patternId: body.patternId,
        title: body.title,
        time: body.time,
        repeat: body.repeat,
        weekdaysJson: JSON.stringify(body.weekdays),
        date: body.date,
        timezone: body.timezone,
        enabled: body.enabled,
        createdAt: nowIso(),
      })
      .returning();
    if (!row) throw new Error('insert returned no row');
    return toReminder(row);
  },

  async updateReminder({ db, user, params, body }) {
    const { userId } = requireUser({ user });
    if (body.patternId) await getPublished(db, body.patternId);
    await assertNotLinked(db, userId, params.id);
    const [row] = await db
      .update(reminders)
      .set({
        patternId: body.patternId,
        title: body.title,
        time: body.time,
        repeat: body.repeat,
        weekdaysJson: JSON.stringify(body.weekdays),
        date: body.date,
        timezone: body.timezone,
        enabled: body.enabled,
      })
      .where(and(eq(reminders.id, params.id), eq(reminders.userId, userId)))
      .returning();
    if (!row) throw notFound('Reminder');
    return toReminder(row);
  },

  async deleteReminder({ db, user, params }) {
    const { userId } = requireUser({ user });
    await assertNotLinked(db, userId, params.id);
    const removed = await db
      .delete(reminders)
      .where(and(eq(reminders.id, params.id), eq(reminders.userId, userId)))
      .returning({ id: reminders.id });
    if (removed.length === 0) throw notFound('Reminder');
    return { ok: true as const };
  },
};
