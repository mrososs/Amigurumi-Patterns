import { DEFAULT_READING_PREFERENCES, type ReadingPreferences } from '@amigurumi/contracts';
import type { MockDb } from '../db.ts';
import { ok, type HandlerGroup } from '../types.ts';
import { notFound, paginate, withUser, withoutOwner } from './util.ts';
import { isPublished, toSummary } from './views.ts';

function publishedPattern(db: MockDb, id: string) {
  const pattern = db.patterns.get(id);
  return pattern && isPublished(pattern) ? pattern : null;
}

export function readingPrefsOf(db: MockDb, userId: string, now: Date): ReadingPreferences {
  return (
    db.readingPrefs.get(userId) ?? { ...DEFAULT_READING_PREFERENCES, updatedAt: now.toISOString() }
  );
}

export const libraryHandlers: HandlerGroup<
  | 'listFavorites'
  | 'addFavorite'
  | 'removeFavorite'
  | 'listProgress'
  | 'getProgress'
  | 'putProgress'
  | 'getReadingPreferences'
  | 'updateReadingPreferences'
> = {
  listFavorites: withUser(({ db, input }, me) => {
    const rows = db.favorites
      .filter((f) => f.userId === me.userId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .flatMap((f) => {
        const pattern = publishedPattern(db, f.patternId);
        return pattern
          ? [
              {
                favorite: { patternId: f.patternId, createdAt: f.createdAt },
                pattern: toSummary(db, pattern),
              },
            ]
          : [];
      });
    return ok(paginate(rows, input.query.page, input.query.pageSize));
  }),

  addFavorite: withUser(({ db, input, now }, me) => {
    const pattern = publishedPattern(db, input.params.patternId);
    if (!pattern) return notFound('Pattern');
    // Idempotent PUT: saving twice keeps the original timestamp.
    const existing = db.favorites.find((f) => f.userId === me.userId && f.patternId === pattern.id);
    if (existing) return ok({ patternId: existing.patternId, createdAt: existing.createdAt });
    const created = { userId: me.userId, patternId: pattern.id, createdAt: now.toISOString() };
    db.favorites.push(created);
    return ok({ patternId: created.patternId, createdAt: created.createdAt });
  }),

  removeFavorite: withUser(({ db, input }, me) => {
    const index = db.favorites.findIndex(
      (f) => f.userId === me.userId && f.patternId === input.params.patternId,
    );
    if (index >= 0) db.favorites.splice(index, 1);
    return ok({ ok: true });
  }),

  listProgress: withUser(({ db, input }, me) => {
    const { state, page, pageSize } = input.query;
    const rows = db.progress
      .filter((p) => p.userId === me.userId)
      .filter((p) => !state || (state === 'completed') === (p.completedAt !== null))
      .sort((a, b) => b.lastReadAt.localeCompare(a.lastReadAt))
      .flatMap((p) => {
        const pattern = publishedPattern(db, p.patternId);
        if (!pattern) return [];
        return [{ progress: withoutOwner(p), pattern: toSummary(db, pattern) }];
      });
    return ok(paginate(rows, page, pageSize));
  }),

  getProgress: withUser(({ db, input }, me) => {
    const row = db.progress.find(
      (p) => p.userId === me.userId && p.patternId === input.params.patternId,
    );
    if (!row) return notFound('Reading progress');
    return ok(withoutOwner(row));
  }),

  putProgress: withUser(({ db, input, now }, me) => {
    const pattern = publishedPattern(db, input.params.patternId);
    if (!pattern) return notFound('Pattern');
    const body = input.body;
    const existing = db.progress.find((p) => p.userId === me.userId && p.patternId === pattern.id);
    const stamp = now.toISOString();
    let completedAt = existing?.completedAt ?? null;
    if (body.completed === true) completedAt ??= stamp;
    if (body.completed === false) completedAt = null;
    const next = {
      userId: me.userId,
      patternId: pattern.id,
      scrollRatio: body.scrollRatio,
      blockId: body.blockId,
      articleRevision: body.articleRevision,
      completedAt,
      lastReadAt: stamp,
    };
    if (existing) Object.assign(existing, next);
    else db.progress.push(next);
    if (body.completed === true && !existing?.completedAt) pattern.completions += 1;
    return ok(withoutOwner(next));
  }),

  getReadingPreferences: withUser(({ db, now }, me) => ok(readingPrefsOf(db, me.userId, now))),

  updateReadingPreferences: withUser(({ db, input, now }, me) => {
    const next: ReadingPreferences = {
      ...readingPrefsOf(db, me.userId, now),
      ...input.body,
      updatedAt: now.toISOString(),
    };
    db.readingPrefs.set(me.userId, next);
    return ok(next);
  }),
};
