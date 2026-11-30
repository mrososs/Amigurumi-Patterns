import type { ArticleDocument, BlockNode } from '@amigurumi/article-schema';
import { listTextBlocks } from '@amigurumi/article-schema';
import type {
  AdminPattern,
  AdminUser,
  Category,
  ManagedUser,
  MediaAsset,
  MediaRef,
  PatternDetail,
  PatternSummary,
  Tag,
  User,
} from '@amigurumi/contracts';
import type { MockDb, StoredAdmin, StoredPattern, StoredUser } from '../db.ts';

/** Every media id an article's image blocks reference. */
export function articleMediaIds(article: ArticleDocument): string[] {
  const ids = new Set<string>();
  const visit = (block: BlockNode): void => {
    if (block.type === 'image') ids.add(block.attrs.mediaId);
  };
  article.content.content.forEach(visit);
  return [...ids];
}

export function toMediaRef(asset: MediaAsset): MediaRef {
  return {
    id: asset.id,
    width: asset.width,
    height: asset.height,
    variants: asset.variants,
    placeholder: null,
    altText: asset.altText,
    licenseStatus: asset.license.status,
  };
}

function mediaRef(db: MockDb, id: string | null): MediaRef | null {
  const asset = id ? db.media.get(id) : undefined;
  return asset ? toMediaRef(asset) : null;
}

export function isPublished(pattern: StoredPattern): boolean {
  return pattern.status === 'published';
}

export function publishedCount(db: MockDb, filter: (p: StoredPattern) => boolean): number {
  let n = 0;
  for (const p of db.patterns.values()) if (isPublished(p) && filter(p)) n += 1;
  return n;
}

export function categoryView(db: MockDb, id: string): Category | null {
  const c = db.categories.get(id);
  if (!c) return null;
  return {
    id: c.id,
    slug: c.slug,
    name: c.name,
    description: c.description,
    coverMediaId: c.coverMediaId,
    cover: mediaRef(db, c.coverMediaId),
    sortOrder: c.sortOrder,
    patternCount: publishedCount(db, (p) => p.categoryId === c.id),
  };
}

export function allCategories(db: MockDb): Category[] {
  return [...db.categories.values()]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .flatMap((c) => categoryView(db, c.id) ?? []);
}

export function tagView(db: MockDb, id: string): Tag | null {
  const t = db.tags.get(id);
  if (!t) return null;
  return {
    id: t.id,
    slug: t.slug,
    name: t.name,
    patternCount: publishedCount(db, (p) => p.tagIds.includes(t.id)),
  };
}

export function allTags(db: MockDb): Tag[] {
  return [...db.tags.values()].flatMap((t) => tagView(db, t.id) ?? []);
}

function summaryBase(db: MockDb, p: StoredPattern) {
  return {
    id: p.id,
    slug: p.slug,
    locale: p.locale,
    title: p.title,
    summary: p.summary,
    coverMediaId: p.coverMediaId,
    categoryId: p.categoryId,
    tagIds: p.tagIds,
    difficulty: p.difficulty,
    readingMinutes: p.readingMinutes,
    designer: p.designer,
    credits: p.credits,
    protected: p.protected,
    status: p.status,
    publishedAt: p.publishedAt,
    updatedAt: p.updatedAt,
    cover: mediaRef(db, p.coverMediaId),
  };
}

export function toSummary(db: MockDb, p: StoredPattern): PatternSummary {
  return summaryBase(db, p);
}

/** Cover plus every image the article references, keyed by media id. */
export function mediaMapFor(db: MockDb, p: StoredPattern): Record<string, MediaRef> {
  const out: Record<string, MediaRef> = {};
  for (const id of [...(p.coverMediaId ? [p.coverMediaId] : []), ...articleMediaIds(p.article)]) {
    const ref = mediaRef(db, id);
    if (ref) out[id] = ref;
  }
  return out;
}

export function toDetail(
  db: MockDb,
  p: StoredPattern,
  /** Omit for anonymous callers. */
  favorited?: boolean,
): PatternDetail | null {
  const category = categoryView(db, p.categoryId);
  if (!category) return null;
  return {
    ...summaryBase(db, p),
    category,
    tags: p.tagIds.flatMap((id) => tagView(db, id) ?? []),
    article: p.article,
    media: mediaMapFor(db, p),
    ...(favorited === undefined ? {} : { favorited }),
  };
}

export function toAdminPattern(db: MockDb, p: StoredPattern): AdminPattern {
  return {
    ...summaryBase(db, p),
    article: p.article,
    media: mediaMapFor(db, p),
    scheduledFor: p.scheduledFor,
    createdByAdminId: p.createdByAdminId,
    createdAt: p.createdAt,
  };
}

export function toAdminSummary(db: MockDb, p: StoredPattern) {
  return {
    ...summaryBase(db, p),
    scheduledFor: p.scheduledFor,
    views: p.views,
    completions: p.completions,
  };
}

// ── People ────────────────────────────────────────────────────────────────

export function userView(u: StoredUser): User {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    avatarMediaId: u.avatarMediaId,
    locale: u.locale,
    status: u.status,
    emailVerifiedAt: u.emailVerifiedAt,
    createdAt: u.createdAt,
  };
}

/** Account facts and one aggregate count. Never any private reading content. */
export function managedUser(db: MockDb, u: StoredUser): ManagedUser {
  const completed = db.progress.filter((p) => p.userId === u.id && p.completedAt !== null).length;
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    locale: u.locale,
    status: u.status,
    createdAt: u.createdAt,
    lastActiveAt: u.lastActiveAt,
    completedPatterns: u.completedBase + completed,
  };
}

export function adminView(a: StoredAdmin): AdminUser {
  return {
    id: a.id,
    email: a.email,
    displayName: a.displayName,
    role: a.role,
    status: a.status,
    lastLoginAt: a.lastLoginAt,
    createdAt: a.createdAt,
  };
}

// ── Media usage & search ──────────────────────────────────────────────────

export function mediaUsage(db: MockDb, mediaId: string): number {
  let n = 0;
  for (const p of db.patterns.values()) {
    if (p.coverMediaId === mediaId || articleMediaIds(p.article).includes(mediaId)) n += 1;
  }
  for (const c of db.categories.values()) if (c.coverMediaId === mediaId) n += 1;
  return n;
}

/** Public while a published pattern (cover or image) or a category cover uses the asset. */
export function isMediaPublic(db: MockDb, mediaId: string): boolean {
  for (const p of db.patterns.values()) {
    if (!isPublished(p)) continue;
    if (p.coverMediaId === mediaId || articleMediaIds(p.article).includes(mediaId)) return true;
  }
  for (const c of db.categories.values()) if (c.coverMediaId === mediaId) return true;
  return false;
}

export function mediaView(db: MockDb, asset: MediaAsset): MediaAsset {
  return { ...asset, usageCount: mediaUsage(db, asset.id) };
}

/** Folds Arabic diacritics, tatweel and the alef / yeh / teh-marbuta variants, then lower-cases. */
export function normalizeSearch(value: string): string {
  return value
    .normalize('NFKC')
    .replace(/[ً-ٰٟـ]/gu, '')
    .replace(/[أإآٱ]/gu, 'ا')
    .replace(/ى/gu, 'ي')
    .replace(/ة/gu, 'ه')
    .toLowerCase();
}

export function searchText(p: StoredPattern): string {
  const body = listTextBlocks(p.article)
    .map((b) => b.text)
    .join(' ');
  return normalizeSearch(`${p.title} ${p.summary} ${body}`);
}
