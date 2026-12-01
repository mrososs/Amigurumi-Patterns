import {
  estimateReadingMinutes,
  parseArticle,
  safeParseArticle,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { MockDb, StoredPattern } from '../db.ts';
import { fail, ok, type HandlerGroup } from '../types.ts';
import { fanOut } from './fanout.ts';
import { notFound, paginate, withAdmin } from './util.ts';
import { normalizeSearch, toAdminPattern, toAdminSummary } from './views.ts';

type Detail = { path: string; message: string };

/** References a writer may set: category, tags, cover and the images inside the article. */
function referenceProblems(
  db: MockDb,
  fields: {
    categoryId?: string;
    tagIds?: string[];
    coverMediaId?: string | null;
    article?: ArticleDocument;
  },
): Detail[] {
  const problems: Detail[] = [];
  if (fields.categoryId !== undefined && !db.categories.has(fields.categoryId)) {
    problems.push({ path: 'categoryId', message: 'Category does not exist' });
  }
  fields.tagIds?.forEach((id, i) => {
    if (!db.tags.has(id)) problems.push({ path: `tagIds.${i}`, message: 'Tag does not exist' });
  });
  if (fields.coverMediaId && !db.media.has(fields.coverMediaId)) {
    problems.push({ path: 'coverMediaId', message: 'Media asset does not exist' });
  }
  fields.article?.content.content.forEach((block, i) => {
    if (block.type === 'image' && !db.media.has(block.attrs.mediaId)) {
      problems.push({
        path: `article.content.content.${i}.attrs.mediaId`,
        message: 'Media asset does not exist',
      });
    }
  });
  return problems;
}

function slugTaken(db: MockDb, slug: string, exceptId: string | null): boolean {
  return [...db.patterns.values()].some((p) => p.slug === slug && p.id !== exceptId);
}

/**
 * Licence gate. Production refuses anything that is not `confirmed`; the mock is a prototype, so only
 * `blocked` assets (another maker's watermark) are refused and the others are allowed through.
 */
function publishProblems(db: MockDb, p: StoredPattern): Detail[] {
  const problems: Detail[] = [];
  if (!p.title.trim()) problems.push({ path: 'title', message: 'A title is required' });
  if (!p.summary.trim()) problems.push({ path: 'summary', message: 'A summary is required' });
  if (!db.categories.has(p.categoryId)) {
    problems.push({ path: 'categoryId', message: 'Category does not exist' });
  }
  if (!p.coverMediaId)
    problems.push({ path: 'coverMediaId', message: 'A cover image is required' });
  const check = (id: string, path: string): void => {
    const asset = db.media.get(id);
    if (!asset) problems.push({ path, message: 'Media asset does not exist' });
    else if (asset.license.status === 'blocked') {
      problems.push({ path, message: `Media licence is blocked (${asset.fileName})` });
    }
  };
  if (p.coverMediaId) check(p.coverMediaId, 'coverMediaId');
  p.article.content.content.forEach((block, i) => {
    if (block.type === 'image')
      check(block.attrs.mediaId, `article.content.content.${i}.attrs.mediaId`);
  });
  return problems;
}

function removePatternReferences(db: MockDb, id: string): void {
  db.favorites = db.favorites.filter((f) => f.patternId !== id);
  db.progress = db.progress.filter((f) => f.patternId !== id);
  db.highlights = db.highlights.filter((f) => f.patternId !== id);
  db.notes = db.notes.filter((f) => f.patternId !== id);
  for (const r of db.reminders) if (r.patternId === id) r.patternId = null;
  for (const n of db.notifications) if (n.patternId === id) n.patternId = null;
  for (const b of db.broadcasts.values()) if (b.patternId === id) b.patternId = null;
}

export const adminPatternHandlers: HandlerGroup<
  | 'adminListPatterns'
  | 'adminCreatePattern'
  | 'adminGetPattern'
  | 'adminUpdatePattern'
  | 'adminPublishPattern'
  | 'adminUnpublishPattern'
  | 'adminArchivePattern'
  | 'adminDeletePattern'
  | 'adminValidateArticle'
> = {
  adminListPatterns: withAdmin(({ db, input }) => {
    const q = input.query;
    const needle = q.search ? normalizeSearch(q.search) : null;
    const items = [...db.patterns.values()].filter(
      (p) =>
        (!q.status || p.status === q.status) &&
        (!q.locale || p.locale === q.locale) &&
        (!q.categoryId || p.categoryId === q.categoryId) &&
        (!needle || normalizeSearch(`${p.title} ${p.slug}`).includes(needle)),
    );
    if (q.sort === 'title') items.sort((a, b) => a.title.localeCompare(b.title));
    else if (q.sort === 'views') items.sort((a, b) => b.views - a.views);
    else items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    const page = paginate(items, q.page, q.pageSize);
    return ok({ ...page, items: page.items.map((p) => toAdminSummary(db, p)) });
  }),

  adminCreatePattern: withAdmin(({ db, input, now }, admin) => {
    const body = input.body;
    const problems = referenceProblems(db, body);
    if (problems.length > 0) return fail('validation_failed', 'Invalid references', problems);
    if (slugTaken(db, body.slug, null)) {
      return fail('conflict', 'Slug already in use', [
        { path: 'slug', message: 'Slug already in use' },
      ]);
    }
    const article: ArticleDocument = { ...body.article, revision: 1 };
    const stamp = now.toISOString();
    const pattern: StoredPattern = {
      id: db.nextId(),
      slug: body.slug,
      locale: body.locale,
      title: body.title,
      summary: body.summary,
      coverMediaId: body.coverMediaId,
      categoryId: body.categoryId,
      tagIds: body.tagIds,
      difficulty: body.difficulty,
      readingMinutes: estimateReadingMinutes(article),
      designer: body.designer,
      credits: body.credits,
      protected: body.protected,
      status: 'draft',
      scheduledFor: null,
      publishedAt: null,
      createdByAdminId: admin.adminId,
      createdAt: stamp,
      updatedAt: stamp,
      article,
      views: 0,
      completions: 0,
    };
    db.patterns.set(pattern.id, pattern);
    return ok(toAdminPattern(db, pattern), 201);
  }),

  adminGetPattern: withAdmin(({ db, input }) => {
    const p = db.patterns.get(input.params.id);
    return p ? ok(toAdminPattern(db, p)) : notFound('Pattern');
  }),

  adminUpdatePattern: withAdmin(({ db, input, now }) => {
    const p = db.patterns.get(input.params.id);
    if (!p) return notFound('Pattern');
    const { expectedRevision, ...changes } = input.body;
    if (expectedRevision !== p.article.revision) {
      return fail('revision_conflict', 'The article was changed by someone else', [
        { path: 'expectedRevision', message: `Current revision is ${p.article.revision}` },
      ]);
    }
    if (changes.article && changes.article.revision !== expectedRevision + 1) {
      return fail('validation_failed', 'Article revision must be expectedRevision + 1', [
        { path: 'article.revision', message: `Expected ${expectedRevision + 1}` },
      ]);
    }
    const problems = referenceProblems(db, changes);
    if (problems.length > 0) return fail('validation_failed', 'Invalid references', problems);
    if (changes.slug !== undefined && slugTaken(db, changes.slug, p.id)) {
      return fail('conflict', 'Slug already in use', [
        { path: 'slug', message: 'Slug already in use' },
      ]);
    }
    if (changes.slug !== undefined) p.slug = changes.slug;
    if (changes.locale !== undefined) p.locale = changes.locale;
    if (changes.title !== undefined) p.title = changes.title;
    if (changes.summary !== undefined) p.summary = changes.summary;
    if (changes.coverMediaId !== undefined) p.coverMediaId = changes.coverMediaId;
    if (changes.categoryId !== undefined) p.categoryId = changes.categoryId;
    if (changes.tagIds !== undefined) p.tagIds = changes.tagIds;
    if (changes.difficulty !== undefined) p.difficulty = changes.difficulty;
    if (changes.designer !== undefined) p.designer = changes.designer;
    if (changes.credits !== undefined) p.credits = changes.credits;
    if (changes.protected !== undefined) p.protected = changes.protected;
    if (changes.article) {
      p.article = changes.article;
      p.readingMinutes = estimateReadingMinutes(changes.article);
    }
    p.updatedAt = now.toISOString();
    return ok(toAdminPattern(db, p));
  }),

  adminPublishPattern: withAdmin(({ db, input, now }) => {
    const p = db.patterns.get(input.params.id);
    if (!p) return notFound('Pattern');
    const { expectedRevision, scheduledFor } = input.body;
    if (expectedRevision !== p.article.revision) {
      return fail('revision_conflict', 'The article was changed by someone else', [
        { path: 'expectedRevision', message: `Current revision is ${p.article.revision}` },
      ]);
    }
    if (p.status === 'published') return fail('conflict', 'Pattern is already published');
    const shape = safeParseArticle(p.article);
    if (!shape.success) {
      return fail(
        'validation_failed',
        'Article is invalid',
        shape.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const problems = publishProblems(db, p);
    if (problems.length > 0) {
      return fail('content_unsafe', 'Pattern cannot be published', problems);
    }
    const future = scheduledFor !== undefined && Date.parse(scheduledFor) > now.getTime();
    p.updatedAt = now.toISOString();
    if (future) {
      p.status = 'scheduled';
      p.scheduledFor = scheduledFor;
      p.publishedAt = null;
    } else {
      p.status = 'published';
      p.scheduledFor = null;
      p.publishedAt = now.toISOString();
      fanOut(db, now, {
        kind: 'new-pattern',
        title: p.locale === 'ar' ? `باترون جديد: ${p.title}` : `New pattern: ${p.title}`,
        body: p.summary || p.title,
        patternId: p.id,
        audience: p.locale,
      });
    }
    return ok(toAdminPattern(db, p));
  }),

  adminUnpublishPattern: withAdmin(({ db, input, now }) => {
    const p = db.patterns.get(input.params.id);
    if (!p) return notFound('Pattern');
    p.status = 'draft';
    p.publishedAt = null;
    p.scheduledFor = null;
    p.updatedAt = now.toISOString();
    return ok(toAdminPattern(db, p));
  }),

  // Hidden from readers exactly like a draft (isPublished is false), but readers' notes and progress are kept.
  adminArchivePattern: withAdmin(({ db, input, now }) => {
    const p = db.patterns.get(input.params.id);
    if (!p) return notFound('Pattern');
    p.status = 'archived';
    p.scheduledFor = null;
    p.updatedAt = now.toISOString();
    return ok(toAdminPattern(db, p));
  }),

  adminDeletePattern: withAdmin(({ db, input }) => {
    if (!db.patterns.delete(input.params.id)) return notFound('Pattern');
    removePatternReferences(db, input.params.id);
    return ok({ ok: true });
  }),

  adminValidateArticle: withAdmin(({ db, input }) => {
    const parsed = safeParseArticle(input.body.article);
    if (!parsed.success) {
      return ok({
        valid: false,
        errors: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        article: null,
      });
    }
    const errors = referenceProblems(db, { article: parsed.data });
    return ok({
      valid: errors.length === 0,
      errors,
      article: errors.length === 0 ? parseArticle(parsed.data) : null,
    });
  }),
};
