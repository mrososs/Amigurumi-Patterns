import { and, asc, desc, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { Context } from 'hono';
import {
  categories,
  mediaAssets,
  patternArticles,
  patternArticleRevisions,
  patternMedia,
  patterns,
  patternTags,
  tags,
} from '@amigurumi/database';
import {
  estimateReadingMinutes,
  listTextBlocks,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type {
  Category,
  MediaRef,
  Paginated,
  PatternDetail,
  PatternSummary,
  Tag,
} from '@amigurumi/contracts';
import type { Db } from '../db/client.ts';
import type { AppEnv } from '../env.ts';
import { notFound, validationFailed } from '../utils/errors.ts';
import { normalizeSearch } from '../utils/text.ts';

export type PatternRow = typeof patterns.$inferSelect;

export function mediaBaseUrl(c: Context<AppEnv>): string {
  return c.var.config.mediaPublicBaseUrl || `${new URL(c.req.url).origin}/api/v1/media`;
}

// ── Serializers ───────────────────────────────────────────────────────────

export function toMediaRef(row: typeof mediaAssets.$inferSelect, base: string): MediaRef {
  return {
    id: row.id,
    width: row.width ?? 1,
    height: row.height ?? 1,
    variants: [{ width: row.width ?? 1, url: `${base}/${row.id}` }],
    placeholder: null,
    // The STORED licence state. Never defaulted to "confirmed".
    licenseStatus: row.licenseStatus,
    altText: {
      ...(row.altAr ? { ar: row.altAr } : {}),
      ...(row.altEn ? { en: row.altEn } : {}),
    },
  };
}

export async function loadMediaRefs(
  db: Db,
  ids: string[],
  base: string,
): Promise<Map<string, MediaRef>> {
  const unique = [...new Set(ids)];
  const map = new Map<string, MediaRef>();
  if (unique.length === 0) return map;
  // D1 allows 100 bound parameters per statement: long articles can reference more images than that.
  for (const part of chunks(unique, ID_CHUNK)) {
    const rows = await db
      .select()
      .from(mediaAssets)
      .where(and(inArray(mediaAssets.id, part), eq(mediaAssets.state, 'ready')));
    for (const row of rows) map.set(row.id, toMediaRef(row, base));
  }
  return map;
}

export function toCategory(
  row: typeof categories.$inferSelect,
  patternCount: number,
  cover: MediaRef | null = null,
): Category {
  return {
    id: row.id,
    slug: row.slug,
    name: { ar: row.nameAr, en: row.nameEn },
    description:
      row.descriptionAr || row.descriptionEn
        ? { ar: row.descriptionAr ?? '', en: row.descriptionEn ?? '' }
        : null,
    coverMediaId: row.coverMediaId,
    cover,
    sortOrder: row.sortOrder,
    patternCount,
  };
}

export function toTag(row: typeof tags.$inferSelect, patternCount: number): Tag {
  return { id: row.id, slug: row.slug, name: { ar: row.nameAr, en: row.nameEn }, patternCount };
}

/**
 * Categories with their counts and resolved covers. ONE query resolves every cover (no N+1), and only assets that are
 * "ready" are returned, so an unfinished upload can never surface as a cover.
 */
export async function toCategories(
  c: Context<AppEnv>,
  rows: (typeof categories.$inferSelect)[],
  counts: Map<string, number>,
): Promise<Category[]> {
  const covers = await loadMediaRefs(
    c.var.db,
    rows.flatMap((r) => (r.coverMediaId ? [r.coverMediaId] : [])),
    mediaBaseUrl(c),
  );
  return rows.map((row) =>
    toCategory(
      row,
      counts.get(row.id) ?? 0,
      row.coverMediaId ? (covers.get(row.coverMediaId) ?? null) : null,
    ),
  );
}

export async function tagIdsByPattern(
  db: Db,
  patternIds: string[],
): Promise<Map<string, string[]>> {
  const map = new Map<string, string[]>();
  if (patternIds.length === 0) return map;
  const rows = await db
    .select()
    .from(patternTags)
    .where(inArray(patternTags.patternId, patternIds));
  for (const r of rows) map.set(r.patternId, [...(map.get(r.patternId) ?? []), r.tagId]);
  return map;
}

function parseCredits(json: string): { label: string; url: string | null }[] {
  try {
    const parsed: unknown = JSON.parse(json);
    return Array.isArray(parsed) ? (parsed as { label: string; url: string | null }[]) : [];
  } catch {
    return [];
  }
}

function baseFields(row: PatternRow, tagIds: string[]) {
  return {
    id: row.id,
    slug: row.slug,
    locale: row.locale,
    title: row.title,
    summary: row.summary,
    coverMediaId: row.coverMediaId,
    categoryId: row.categoryId,
    tagIds,
    difficulty: row.difficulty,
    readingMinutes: row.readingMinutes,
    designer: { name: row.designerName, url: row.designerUrl },
    credits: parseCredits(row.creditsJson),
    protected: row.isProtected,
    status: row.status,
    publishedAt: row.publishedAt,
    updatedAt: row.updatedAt,
  };
}

export async function toSummaries(
  db: Db,
  rows: PatternRow[],
  base: string,
): Promise<PatternSummary[]> {
  const tagMap = await tagIdsByPattern(
    db,
    rows.map((r) => r.id),
  );
  const media = await loadMediaRefs(
    db,
    rows.flatMap((r) => (r.coverMediaId ? [r.coverMediaId] : [])),
    base,
  );
  return rows.map((row) => ({
    ...baseFields(row, tagMap.get(row.id) ?? []),
    cover: row.coverMediaId ? (media.get(row.coverMediaId) ?? null) : null,
  }));
}

// ── Queries ───────────────────────────────────────────────────────────────

export const PUBLISHED = eq(patterns.status, 'published');

export interface ListOptions {
  where: SQL[];
  order: 'newest' | 'popular' | 'title';
  page: number;
  pageSize: number;
}

export async function pagePatterns(
  c: Context<AppEnv>,
  opts: ListOptions,
): Promise<Paginated<PatternSummary>> {
  const db = c.var.db;
  const where = and(...opts.where);
  const orderBy =
    opts.order === 'popular'
      ? [desc(patterns.viewCount), desc(patterns.publishedAt)]
      : opts.order === 'title'
        ? [asc(patterns.title)]
        : [desc(patterns.publishedAt), desc(patterns.id)];

  const [countRow] = await db
    .select({ n: sql<number>`count(*)` })
    .from(patterns)
    .where(where);
  const total = Number(countRow?.n ?? 0);
  const rows = await db
    .select()
    .from(patterns)
    .where(where)
    .orderBy(...orderBy)
    .limit(opts.pageSize)
    .offset((opts.page - 1) * opts.pageSize);
  return {
    items: await toSummaries(db, rows, mediaBaseUrl(c)),
    page: opts.page,
    pageSize: opts.pageSize,
    total,
    hasMore: opts.page * opts.pageSize < total,
  };
}

export async function categoryCounts(db: Db): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: patterns.categoryId, n: sql<number>`count(*)` })
    .from(patterns)
    .where(PUBLISHED)
    .groupBy(patterns.categoryId);
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

export async function tagCounts(db: Db): Promise<Map<string, number>> {
  const rows = await db
    .select({ id: patternTags.tagId, n: sql<number>`count(*)` })
    .from(patternTags)
    .innerJoin(patterns, eq(patterns.id, patternTags.patternId))
    .where(PUBLISHED)
    .groupBy(patternTags.tagId);
  return new Map(rows.map((r) => [r.id, Number(r.n)]));
}

export function parseArticleJson(json: string): ArticleDocument {
  return JSON.parse(json) as ArticleDocument;
}

function imageMediaIds(article: ArticleDocument): string[] {
  return article.content.content.flatMap((b) => (b.type === 'image' ? [b.attrs.mediaId] : []));
}

/** Full reader payload. `row` must already be authorised by the caller (published, or an admin request). */
export async function buildDetail(
  c: Context<AppEnv>,
  row: PatternRow,
): Promise<PatternDetail | null> {
  const db = c.var.db;
  const [articleRow] = await db
    .select()
    .from(patternArticles)
    .where(eq(patternArticles.patternId, row.id))
    .limit(1);
  const [categoryRow] = await db
    .select()
    .from(categories)
    .where(eq(categories.id, row.categoryId))
    .limit(1);
  if (!articleRow || !categoryRow) return null;

  const article = parseArticleJson(articleRow.documentJson);
  const tagRows = await db
    .select({ tag: tags })
    .from(patternTags)
    .innerJoin(tags, eq(tags.id, patternTags.tagId))
    .where(eq(patternTags.patternId, row.id));
  const [tCounts, cCounts] = await Promise.all([tagCounts(db), categoryCounts(db)]);
  const ids = [...imageMediaIds(article), ...(row.coverMediaId ? [row.coverMediaId] : [])];
  const media = await loadMediaRefs(db, ids, mediaBaseUrl(c));

  return {
    ...baseFields(
      row,
      tagRows.map((t) => t.tag.id),
    ),
    cover: row.coverMediaId ? (media.get(row.coverMediaId) ?? null) : null,
    category: (await toCategories(c, [categoryRow], cCounts))[0] as Category,
    tags: tagRows.map((t) => toTag(t.tag, tCounts.get(t.tag.id) ?? 0)),
    article,
    media: Object.fromEntries(media),
  };
}

// ── Article persistence ───────────────────────────────────────────────────

export function articleSearchText(
  title: string,
  summary: string,
  article: ArticleDocument,
): string {
  return normalizeSearch([title, summary, ...listTextBlocks(article).map((b) => b.text)].join(' '));
}

export function articleReadingMinutes(article: ArticleDocument): number {
  return estimateReadingMinutes(article);
}

/** Every media id the pattern uses (cover + article images). Throws a 400 if any does not exist or is unfinished. */
export async function resolveMediaUsage(
  db: Db,
  coverMediaId: string | null,
  article: ArticleDocument,
): Promise<string[]> {
  const ids = [...new Set([...imageMediaIds(article), ...(coverMediaId ? [coverMediaId] : [])])];
  if (ids.length === 0) return ids;
  const found: { id: string }[] = [];
  for (const part of chunks(ids, ID_CHUNK)) {
    found.push(
      ...(await db
        .select({ id: mediaAssets.id })
        .from(mediaAssets)
        .where(and(inArray(mediaAssets.id, part), eq(mediaAssets.state, 'ready')))),
    );
  }
  const foundIds = new Set(found.map((f) => f.id));
  const missing = ids.filter((id) => !foundIds.has(id));
  if (missing.length > 0) {
    throw validationFailed(
      'Article or cover references unknown media',
      missing.map((id) => ({ path: 'mediaId', message: id })),
    );
  }
  return ids;
}

/** D1 allows 100 bound parameters per statement. */
const ID_CHUNK = 90;
const ROW_CHUNK = 40;

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

export const MAX_REVISIONS = 30;

/** Prunes history beyond the newest {@link MAX_REVISIONS} revisions. */
export function pruneRevisions(db: Db, patternId: string, currentRevision: number) {
  return db
    .delete(patternArticleRevisions)
    .where(
      and(
        eq(patternArticleRevisions.patternId, patternId),
        sql`${patternArticleRevisions.revision} <= ${currentRevision - MAX_REVISIONS}`,
      ),
    );
}

export function replaceMediaUsage(db: Db, patternId: string, mediaIds: string[]) {
  return [
    db.delete(patternMedia).where(eq(patternMedia.patternId, patternId)),
    // two bound parameters per row, and D1 allows 100 per statement
    ...chunks(mediaIds, ROW_CHUNK).map((part) =>
      db.insert(patternMedia).values(part.map((mediaId) => ({ patternId, mediaId }))),
    ),
  ] as const;
}

export async function getPublished(db: Db, id: string): Promise<PatternRow> {
  const [row] = await db
    .select()
    .from(patterns)
    .where(and(eq(patterns.id, id), PUBLISHED))
    .limit(1);
  if (!row) throw notFound('Pattern');
  return row;
}
