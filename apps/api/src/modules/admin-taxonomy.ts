import { and, eq, ne, sql } from 'drizzle-orm';
import { categories, mediaAssets, patterns, tags } from '@amigurumi/database';
import type { Db } from '../db/client.ts';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import type { Category } from '@amigurumi/contracts';
import { categoryCounts, tagCounts, toCategories, toTag } from '../services/patterns.ts';
import { conflict, notFound, validationFailed } from '../utils/errors.ts';
import { uuidv7 } from '../utils/ids.ts';

async function assertCover(db: Db, mediaId: string | null): Promise<void> {
  if (!mediaId) return;
  const [row] = await db
    .select({ id: mediaAssets.id })
    .from(mediaAssets)
    .where(and(eq(mediaAssets.id, mediaId), eq(mediaAssets.state, 'ready')))
    .limit(1);
  if (!row)
    throw validationFailed('Unknown cover media', [{ path: 'coverMediaId', message: mediaId }]);
}

export const adminTaxonomyHandlers: HandlerMap = {
  async adminCreateCategory({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    const [dup] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.slug, body.slug))
      .limit(1);
    if (dup) throw conflict('Slug is already in use');
    await assertCover(db, body.coverMediaId);
    const [row] = await db
      .insert(categories)
      .values({
        id: uuidv7(),
        slug: body.slug,
        nameAr: body.name.ar,
        nameEn: body.name.en,
        descriptionAr: body.description?.ar ?? null,
        descriptionEn: body.description?.en ?? null,
        coverMediaId: body.coverMediaId,
        sortOrder: body.sortOrder,
      })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await audit(c, adminId, 'category.create', 'category', row.id, { slug: row.slug });
    return (await toCategories(c, [row], new Map()))[0] as Category;
  },

  async adminUpdateCategory({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const [dup] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(and(eq(categories.slug, body.slug), ne(categories.id, params.id)))
      .limit(1);
    if (dup) throw conflict('Slug is already in use');
    await assertCover(db, body.coverMediaId);
    const [row] = await db
      .update(categories)
      .set({
        slug: body.slug,
        nameAr: body.name.ar,
        nameEn: body.name.en,
        descriptionAr: body.description?.ar ?? null,
        descriptionEn: body.description?.en ?? null,
        coverMediaId: body.coverMediaId,
        sortOrder: body.sortOrder,
      })
      .where(eq(categories.id, params.id))
      .returning();
    if (!row) throw notFound('Category');
    await audit(c, adminId, 'category.update', 'category', row.id);
    return (await toCategories(c, [row], await categoryCounts(db)))[0] as Category;
  },

  async adminDeleteCategory({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const [used] = await db
      .select({ n: sql<number>`count(*)` })
      .from(patterns)
      .where(eq(patterns.categoryId, params.id));
    if (Number(used?.n ?? 0) > 0) throw conflict('The category still contains patterns');
    const removed = await db
      .delete(categories)
      .where(eq(categories.id, params.id))
      .returning({ id: categories.id });
    if (removed.length === 0) throw notFound('Category');
    await audit(c, adminId, 'category.delete', 'category', params.id);
    return { ok: true as const };
  },

  async adminCreateTag({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    const [dup] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(eq(tags.slug, body.slug))
      .limit(1);
    if (dup) throw conflict('Slug is already in use');
    const [row] = await db
      .insert(tags)
      .values({ id: uuidv7(), slug: body.slug, nameAr: body.name.ar, nameEn: body.name.en })
      .returning();
    if (!row) throw new Error('insert returned no row');
    await audit(c, adminId, 'tag.create', 'tag', row.id, { slug: row.slug });
    return toTag(row, 0);
  },

  async adminUpdateTag({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const [dup] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.slug, body.slug), ne(tags.id, params.id)))
      .limit(1);
    if (dup) throw conflict('Slug is already in use');
    const [row] = await db
      .update(tags)
      .set({ slug: body.slug, nameAr: body.name.ar, nameEn: body.name.en })
      .where(eq(tags.id, params.id))
      .returning();
    if (!row) throw notFound('Tag');
    await audit(c, adminId, 'tag.update', 'tag', row.id);
    return toTag(row, (await tagCounts(db)).get(row.id) ?? 0);
  },

  async adminDeleteTag({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const removed = await db.delete(tags).where(eq(tags.id, params.id)).returning({ id: tags.id });
    if (removed.length === 0) throw notFound('Tag');
    await audit(c, adminId, 'tag.delete', 'tag', params.id);
    return { ok: true as const };
  },
};
