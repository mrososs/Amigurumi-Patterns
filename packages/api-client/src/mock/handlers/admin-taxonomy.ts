import type { MockDb } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { notFound, withAdmin } from './util.ts';
import { categoryView, tagView } from './views.ts';

function slugConflict(
  items: Iterable<{ id: string; slug: string }>,
  slug: string,
  exceptId: string | null,
) {
  for (const item of items) {
    if (item.slug === slug && item.id !== exceptId) {
      return fail('conflict', 'Slug already in use', [
        { path: 'slug', message: 'Slug already in use' },
      ]);
    }
  }
  return null;
}

function missingCover(db: MockDb, coverMediaId: string | null) {
  return coverMediaId && !db.media.has(coverMediaId)
    ? fail('validation_failed', 'Unknown cover media', [
        { path: 'coverMediaId', message: 'Media asset does not exist' },
      ])
    : null;
}

export const adminTaxonomyHandlers: HandlerGroup<
  | 'adminCreateCategory'
  | 'adminUpdateCategory'
  | 'adminDeleteCategory'
  | 'adminCreateTag'
  | 'adminUpdateTag'
  | 'adminDeleteTag'
> = {
  adminCreateCategory: withAdmin(({ db, input }) => {
    const body = input.body;
    const error =
      slugConflict(db.categories.values(), body.slug, null) ?? missingCover(db, body.coverMediaId);
    if (error) return error;
    const category = { id: db.nextId(), ...body };
    db.categories.set(category.id, category);
    const view = categoryView(db, category.id);
    return view ? ok(view, 201) : fail('internal_error', 'Category vanished');
  }),

  adminUpdateCategory: withAdmin(({ db, input }) => {
    const existing = db.categories.get(input.params.id);
    if (!existing) return notFound('Category');
    const body = input.body;
    const error =
      slugConflict(db.categories.values(), body.slug, existing.id) ??
      missingCover(db, body.coverMediaId);
    if (error) return error;
    Object.assign(existing, body);
    const view = categoryView(db, existing.id);
    return view ? ok(view) : fail('internal_error', 'Category vanished');
  }),

  adminDeleteCategory: withAdmin(({ db, input }) => {
    const id = input.params.id;
    if (!db.categories.has(id)) return notFound('Category');
    const inUse = [...db.patterns.values()].filter((p) => p.categoryId === id).length;
    if (inUse > 0) {
      return fail('conflict', `Category still has ${inUse} pattern(s)`, [
        { path: 'id', message: 'Move or delete its patterns first' },
      ]);
    }
    db.categories.delete(id);
    return ok({ ok: true });
  }),

  adminCreateTag: withAdmin(({ db, input }) => {
    const error = slugConflict(db.tags.values(), input.body.slug, null);
    if (error) return error;
    const tag = { id: db.nextId(), ...input.body };
    db.tags.set(tag.id, tag);
    const view = tagView(db, tag.id);
    return view ? ok(view, 201) : fail('internal_error', 'Tag vanished');
  }),

  adminUpdateTag: withAdmin(({ db, input }) => {
    const existing = db.tags.get(input.params.id);
    if (!existing) return notFound('Tag');
    const error = slugConflict(db.tags.values(), input.body.slug, existing.id);
    if (error) return error;
    Object.assign(existing, input.body);
    const view = tagView(db, existing.id);
    return view ? ok(view) : fail('internal_error', 'Tag vanished');
  }),

  adminDeleteTag: withAdmin(({ db, input }) => {
    const id = input.params.id;
    if (!db.tags.delete(id)) return notFound('Tag');
    for (const p of db.patterns.values()) p.tagIds = p.tagIds.filter((t) => t !== id);
    return ok({ ok: true });
  }),
};
