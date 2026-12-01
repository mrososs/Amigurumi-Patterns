import { and, asc, desc, eq, inArray, like, or, sql, isNull } from 'drizzle-orm';
import {
  categories,
  highlights,
  mediaAssets,
  patternArticleRevisions,
  patternArticles,
  patterns,
  patternTags,
  stickyNotes,
  tags,
} from '@amigurumi/database';
import type { Context } from 'hono';
import type { AdminPattern } from '@amigurumi/contracts';
import type { Db } from '../db/client.ts';
import type { AppEnv } from '../env.ts';
import { requireAdmin, type HandlerMap } from '../routes/define.ts';
import { audit } from '../services/audit.ts';
import { fanOutNotification } from '../services/notify.ts';
import {
  articleReadingMinutes,
  articleSearchText,
  mediaBaseUrl,
  loadMediaRefs,
  parseArticleJson,
  pruneRevisions,
  replaceMediaUsage,
  resolveMediaUsage,
  toSummaries,
  type PatternRow,
} from '../services/patterns.ts';
import { ApiException, conflict, notFound, validationFailed } from '../utils/errors.ts';
import { nowIso, uuidv7 } from '../utils/ids.ts';

async function loadRow(db: Db, id: string): Promise<PatternRow> {
  const [row] = await db.select().from(patterns).where(eq(patterns.id, id)).limit(1);
  if (!row) throw notFound('Pattern');
  return row;
}

async function buildAdmin(c: Context<AppEnv>, row: PatternRow): Promise<AdminPattern> {
  const db = c.var.db;
  const [articleRow] = await db
    .select()
    .from(patternArticles)
    .where(eq(patternArticles.patternId, row.id))
    .limit(1);
  if (!articleRow) throw notFound('Article');
  const article = parseArticleJson(articleRow.documentJson);
  const [summary] = await toSummaries(db, [row], mediaBaseUrl(c));
  if (!summary) throw notFound('Pattern');
  const ids = article.content.content.flatMap((b) => (b.type === 'image' ? [b.attrs.mediaId] : []));
  const media = await loadMediaRefs(
    db,
    [...ids, ...(row.coverMediaId ? [row.coverMediaId] : [])],
    mediaBaseUrl(c),
  );
  return {
    ...summary,
    article,
    media: Object.fromEntries(media),
    scheduledFor: row.scheduledFor,
    createdByAdminId: row.createdByAdminId,
    createdAt: row.createdAt,
  };
}

async function assertTaxonomy(
  db: Db,
  categoryId: string | undefined,
  tagIds: string[] | undefined,
): Promise<void> {
  if (categoryId) {
    const [c] = await db
      .select({ id: categories.id })
      .from(categories)
      .where(eq(categories.id, categoryId))
      .limit(1);
    if (!c)
      throw validationFailed('Unknown category', [{ path: 'categoryId', message: categoryId }]);
  }
  if (tagIds?.length) {
    const found = await db.select({ id: tags.id }).from(tags).where(inArray(tags.id, tagIds));
    const missing = tagIds.filter((id) => !found.some((f) => f.id === id));
    if (missing.length)
      throw validationFailed(
        'Unknown tag',
        missing.map((m) => ({ path: 'tagIds', message: m })),
      );
  }
}

async function assertSlugFree(db: Db, slug: string, exceptId?: string): Promise<void> {
  const [row] = await db
    .select({ id: patterns.id })
    .from(patterns)
    .where(eq(patterns.slug, slug))
    .limit(1);
  if (row && row.id !== exceptId) throw conflict('Slug is already in use');
}

function revisionConflict(current: number): ApiException {
  return new ApiException('revision_conflict', 'The pattern was changed by someone else', {
    details: [{ path: 'revision', message: String(current) }],
  });
}

export const adminPatternHandlers: HandlerMap = {
  async adminListPatterns({ c, db, query }) {
    const where = and(
      query.status ? eq(patterns.status, query.status) : undefined,
      query.locale ? eq(patterns.locale, query.locale) : undefined,
      query.categoryId ? eq(patterns.categoryId, query.categoryId) : undefined,
      query.search
        ? or(like(patterns.title, `%${query.search}%`), like(patterns.slug, `%${query.search}%`))
        : undefined,
    );
    const order =
      query.sort === 'title'
        ? asc(patterns.title)
        : query.sort === 'views'
          ? desc(patterns.viewCount)
          : desc(patterns.updatedAt);
    const [count] = await db
      .select({ n: sql<number>`count(*)` })
      .from(patterns)
      .where(where);
    const rows = await db
      .select()
      .from(patterns)
      .where(where)
      .orderBy(order)
      .limit(query.pageSize)
      .offset((query.page - 1) * query.pageSize);
    const summaries = await toSummaries(db, rows, mediaBaseUrl(c));
    const total = Number(count?.n ?? 0);
    return {
      items: summaries.map((s, i) => ({
        ...s,
        scheduledFor: rows[i]?.scheduledFor ?? null,
        views: rows[i]?.viewCount ?? 0,
        completions: rows[i]?.completionCount ?? 0,
      })),
      page: query.page,
      pageSize: query.pageSize,
      total,
      hasMore: query.page * query.pageSize < total,
    };
  },

  async adminCreatePattern({ c, db, admin, body }) {
    const { adminId } = requireAdmin({ admin });
    if (body.article.revision !== 1)
      throw validationFailed('A new pattern must start at article revision 1');
    await assertSlugFree(db, body.slug);
    await assertTaxonomy(db, body.categoryId, body.tagIds);
    const mediaIds = await resolveMediaUsage(db, body.coverMediaId, body.article);

    const id = uuidv7();
    const now = nowIso();
    await db.batch([
      db.insert(patterns).values({
        id,
        slug: body.slug,
        locale: body.locale,
        title: body.title,
        summary: body.summary,
        coverMediaId: body.coverMediaId,
        categoryId: body.categoryId,
        difficulty: body.difficulty,
        readingMinutes: articleReadingMinutes(body.article),
        designerName: body.designer.name,
        designerUrl: body.designer.url,
        creditsJson: JSON.stringify(body.credits),
        isProtected: body.protected,
        status: 'draft',
        createdByAdminId: adminId,
        createdAt: now,
        updatedAt: now,
      }),
      db.insert(patternArticles).values({
        patternId: id,
        revision: 1,
        schemaVersion: body.article.schemaVersion,
        documentJson: JSON.stringify(body.article),
        searchText: articleSearchText(body.title, body.summary, body.article),
        updatedAt: now,
      }),
      db.insert(patternArticleRevisions).values({
        patternId: id,
        revision: 1,
        documentJson: JSON.stringify(body.article),
        savedByAdminId: adminId,
        savedAt: now,
      }),
      ...(body.tagIds.length
        ? [db.insert(patternTags).values(body.tagIds.map((tagId) => ({ patternId: id, tagId })))]
        : []),
      ...replaceMediaUsage(db, id, mediaIds),
    ]);
    await audit(c, adminId, 'pattern.create', 'pattern', id, { slug: body.slug });
    return buildAdmin(c, await loadRow(db, id));
  },

  async adminGetPattern({ c, db, params }) {
    return buildAdmin(c, await loadRow(db, params.id));
  },

  async adminUpdatePattern({ c, db, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const row = await loadRow(db, params.id);
    const [current] = await db
      .select()
      .from(patternArticles)
      .where(eq(patternArticles.patternId, row.id))
      .limit(1);
    if (!current) throw notFound('Article');
    if (current.revision !== body.expectedRevision) throw revisionConflict(current.revision);

    if (body.slug !== undefined) await assertSlugFree(db, body.slug, row.id);
    await assertTaxonomy(db, body.categoryId, body.tagIds);

    const article = body.article ?? parseArticleJson(current.documentJson);
    if (body.article && body.article.revision !== current.revision + 1) {
      throw validationFailed('article.revision must be expectedRevision + 1', [
        { path: 'article.revision', message: `expected ${current.revision + 1}` },
      ]);
    }
    const coverMediaId = body.coverMediaId !== undefined ? body.coverMediaId : row.coverMediaId;
    const mediaIds = await resolveMediaUsage(db, coverMediaId, article);

    const title = body.title ?? row.title;
    const summary = body.summary ?? row.summary;
    const now = nowIso();
    const nextRevision = article.revision;

    await db.batch([
      db
        .update(patterns)
        .set({
          ...(body.slug !== undefined ? { slug: body.slug } : {}),
          ...(body.locale !== undefined ? { locale: body.locale } : {}),
          title,
          summary,
          coverMediaId,
          ...(body.categoryId !== undefined ? { categoryId: body.categoryId } : {}),
          ...(body.difficulty !== undefined ? { difficulty: body.difficulty } : {}),
          ...(body.designer !== undefined
            ? { designerName: body.designer.name, designerUrl: body.designer.url }
            : {}),
          ...(body.credits !== undefined ? { creditsJson: JSON.stringify(body.credits) } : {}),
          ...(body.protected !== undefined ? { isProtected: body.protected } : {}),
          readingMinutes: articleReadingMinutes(article),
          updatedAt: now,
        })
        .where(eq(patterns.id, row.id)),
      db
        .update(patternArticles)
        .set({
          revision: nextRevision,
          documentJson: JSON.stringify(article),
          searchText: articleSearchText(title, summary, article),
          updatedAt: now,
        })
        // The revision guard makes the write conditional even under concurrent saves.
        .where(
          and(
            eq(patternArticles.patternId, row.id),
            eq(patternArticles.revision, current.revision),
          ),
        ),
      ...(body.article
        ? [
            db.insert(patternArticleRevisions).values({
              patternId: row.id,
              revision: nextRevision,
              documentJson: JSON.stringify(article),
              savedByAdminId: adminId,
              savedAt: now,
            }),
            pruneRevisions(db, row.id, nextRevision),
          ]
        : []),
      ...(body.tagIds
        ? [
            db.delete(patternTags).where(eq(patternTags.patternId, row.id)),
            ...(body.tagIds.length
              ? [
                  db
                    .insert(patternTags)
                    .values(body.tagIds.map((tagId) => ({ patternId: row.id, tagId }))),
                ]
              : []),
          ]
        : []),
      ...replaceMediaUsage(db, row.id, mediaIds),
    ]);
    await audit(c, adminId, 'pattern.update', 'pattern', row.id, { revision: nextRevision });
    return buildAdmin(c, await loadRow(db, row.id));
  },

  async adminPublishPattern({ c, db, config, admin, params, body }) {
    const { adminId } = requireAdmin({ admin });
    const row = await loadRow(db, params.id);
    const [current] = await db
      .select()
      .from(patternArticles)
      .where(eq(patternArticles.patternId, row.id))
      .limit(1);
    if (!current) throw notFound('Article');
    if (current.revision !== body.expectedRevision) throw revisionConflict(current.revision);

    const problems: { path: string; message: string }[] = [];
    if (!row.coverMediaId)
      problems.push({ path: 'coverMediaId', message: 'A cover image is required' });
    if (!row.summary.trim()) problems.push({ path: 'summary', message: 'A summary is required' });
    // Licence gate (docs/design/ASSETS.md), enforced HERE, not only in the dashboard:
    //  - a `blocked` asset (e.g. carries another maker's watermark) can never be published, in any environment;
    //  - in production every asset must also be `confirmed` (pending / licence-check assets are prototype-only).
    const used = await db
      .select({ id: mediaAssets.id, status: mediaAssets.licenseStatus })
      .from(mediaAssets)
      .where(
        sql`${mediaAssets.id} in (select media_id from pattern_media where pattern_id = ${row.id})`,
      );
    for (const m of used) {
      if (m.status === 'blocked' || (config.isProduction && m.status !== 'confirmed')) {
        problems.push({ path: 'media', message: `${m.id} licence is ${m.status}` });
      }
    }
    if (problems.length)
      throw new ApiException('content_unsafe', 'The pattern cannot be published yet', {
        details: problems,
      });

    const scheduled = body.scheduledFor !== undefined && Date.parse(body.scheduledFor) > Date.now();
    const now = nowIso();
    let firstPublication = false;
    if (scheduled) {
      await db
        .update(patterns)
        .set({
          status: 'scheduled',
          scheduledFor: body.scheduledFor ?? null,
          publishedAt: null,
          updatedAt: now,
        })
        .where(eq(patterns.id, row.id));
    } else {
      // The first publication is CLAIMED with a conditional update (published_at IS NULL). Concurrent publish requests
      // for the same pattern race on this one statement, so exactly one of them wins and notifies readers.
      const claimed = await db
        .update(patterns)
        .set({ status: 'published', scheduledFor: null, publishedAt: now, updatedAt: now })
        .where(and(eq(patterns.id, row.id), isNull(patterns.publishedAt)))
        .returning({ id: patterns.id });
      firstPublication = claimed.length > 0;
      if (!firstPublication) {
        // published before (e.g. re-published after archiving): no second notification
        await db
          .update(patterns)
          .set({ status: 'published', scheduledFor: null, updatedAt: now })
          .where(eq(patterns.id, row.id));
      }
    }

    if (firstPublication) {
      await fanOutNotification(db, {
        kind: 'new-pattern',
        title: row.title,
        body: row.summary.slice(0, 200),
        patternId: row.id,
        locale: row.locale,
      });
    }
    await audit(c, adminId, scheduled ? 'pattern.schedule' : 'pattern.publish', 'pattern', row.id);
    return buildAdmin(c, await loadRow(db, row.id));
  },

  /** Archived: hidden from readers like a draft, but history and readers' notes stay. It can be published again. */
  async adminArchivePattern({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const row = await loadRow(db, params.id);
    await db
      .update(patterns)
      .set({ status: 'archived', scheduledFor: null, updatedAt: nowIso() })
      .where(eq(patterns.id, row.id));
    await audit(c, adminId, 'pattern.archive', 'pattern', row.id);
    return buildAdmin(c, await loadRow(db, row.id));
  },

  async adminUnpublishPattern({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const row = await loadRow(db, params.id);
    await db
      .update(patterns)
      .set({ status: 'draft', scheduledFor: null, publishedAt: null, updatedAt: nowIso() })
      .where(eq(patterns.id, row.id));
    await audit(c, adminId, 'pattern.unpublish', 'pattern', row.id);
    return buildAdmin(c, await loadRow(db, row.id));
  },

  /**
   * Owners only. A pattern that readers have annotated can never be deleted: their private notes and highlights must
   * not vanish silently. Unpublish it instead.
   */
  async adminDeletePattern({ c, db, admin, params }) {
    const { adminId } = requireAdmin({ admin });
    const row = await loadRow(db, params.id);
    const [notes] = await db
      .select({ n: sql<number>`count(*)` })
      .from(stickyNotes)
      .where(eq(stickyNotes.patternId, row.id));
    const [marks] = await db
      .select({ n: sql<number>`count(*)` })
      .from(highlights)
      .where(eq(highlights.patternId, row.id));
    if (Number(notes?.n ?? 0) + Number(marks?.n ?? 0) > 0) {
      throw conflict('Readers have notes on this pattern. Unpublish it instead of deleting it');
    }
    await db.delete(patterns).where(eq(patterns.id, row.id));
    await audit(c, adminId, 'pattern.delete', 'pattern', row.id, { slug: row.slug });
    return { ok: true as const };
  },

  async adminValidateArticle({ body }) {
    const { safeParseArticle } = await import('@amigurumi/article-schema');
    const result = safeParseArticle(body.article);
    return result.success
      ? { valid: true, errors: [], article: result.data }
      : {
          valid: false,
          errors: result.error.issues
            .slice(0, 50)
            .map((i) => ({ path: i.path.join('.'), message: i.message })),
          article: null,
        };
  },
};

// ── Race guards ─────────────────────────────────────────────────────────────
// Two editors can pass the revision/slug pre-check at the same instant. The database then rejects the loser's write
// (UNIQUE / PRIMARY KEY inside the atomic batch, which rolls back completely). Translate that into the contract's 409.
function isConstraintError(error: unknown): boolean {
  const cause = (error as { cause?: { message?: string } } | undefined)?.cause?.message ?? '';
  const own = error instanceof Error ? error.message : '';
  return /UNIQUE|constraint/i.test(`${own} ${cause}`);
}

const update = adminPatternHandlers.adminUpdatePattern;
const create = adminPatternHandlers.adminCreatePattern;

if (update) {
  adminPatternHandlers.adminUpdatePattern = async (ctx) => {
    try {
      return await update(ctx);
    } catch (error) {
      if (error instanceof ApiException || !isConstraintError(error)) throw error;
      const [current] = await ctx.db
        .select({ revision: patternArticles.revision })
        .from(patternArticles)
        .where(eq(patternArticles.patternId, ctx.params.id))
        .limit(1);
      throw revisionConflict(current?.revision ?? 0);
    }
  };
}

if (create) {
  adminPatternHandlers.adminCreatePattern = async (ctx) => {
    try {
      return await create(ctx);
    } catch (error) {
      if (error instanceof ApiException || !isConstraintError(error)) throw error;
      throw conflict('Slug is already in use');
    }
  };
}
