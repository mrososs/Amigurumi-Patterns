import type { ArticleDocument } from '@amigurumi/article-schema';
import { estimateReadingMinutes } from '@amigurumi/article-schema';
import type { Difficulty, PatternStatus } from '@amigurumi/contracts';
import { MOCK_IDS, PATTERN_BASE, uuid } from '../ids.ts';
import { buildArticle } from './articles.ts';
import type { Lang } from './crochet.ts';
import { DESIGNS, type DesignSpec } from './designs.ts';
import { mediaIdOf } from './photos.ts';
import { categoryIdOf, tagIdOf } from './taxonomy.ts';
import { daysAgo } from './time.ts';

export interface StoredPattern {
  id: string;
  slug: string;
  locale: Lang;
  title: string;
  summary: string;
  coverMediaId: string | null;
  categoryId: string;
  tagIds: string[];
  difficulty: Difficulty;
  readingMinutes: number;
  designer: { name: string; url: string | null };
  credits: { label: string; url: string | null }[];
  protected: boolean;
  status: PatternStatus;
  scheduledFor: string | null;
  publishedAt: string | null;
  createdByAdminId: string;
  createdAt: string;
  updatedAt: string;
  article: ArticleDocument;
  /** Aggregate counters shown in the dashboard. Never per-reader data. */
  views: number;
  completions: number;
}

export function patternIdOf(designIndex: number, locale: Lang): string {
  return uuid(PATTERN_BASE + designIndex * 2 + (locale === 'ar' ? 0 : 1));
}

function buildPattern(spec: DesignSpec, designIndex: number, locale: Lang): StoredPattern {
  const status = spec.status ?? 'published';
  const article = buildArticle(spec, locale);
  const lag = locale === 'en' ? 1 : 0;
  const publishedAt =
    status === 'published' || status === 'archived'
      ? daysAgo(spec.publishedDaysAgo + lag, locale === 'en' ? 3 : 0)
      : null;
  const views =
    status === 'draft' || status === 'scheduled'
      ? 0
      : locale === 'ar'
        ? spec.views
        : Math.round(spec.views * 0.55);
  return {
    id: patternIdOf(designIndex, locale),
    slug: locale === 'en' ? spec.key : `${spec.key}-ar`,
    locale,
    title: spec.title[locale],
    summary: spec.summary[locale],
    coverMediaId: mediaIdOf(spec.cover),
    categoryId: categoryIdOf(spec.category),
    tagIds: spec.tags.map(tagIdOf),
    difficulty: spec.difficulty,
    readingMinutes: estimateReadingMinutes(article),
    designer: { name: spec.designer[locale], url: null },
    credits: spec.credits.map((c) => ({ label: c.label[locale], url: c.url })),
    protected: spec.protected,
    status,
    scheduledFor: status === 'scheduled' ? daysAgo(-5) : null,
    publishedAt,
    createdByAdminId: designIndex % 2 === 0 ? MOCK_IDS.editor : MOCK_IDS.owner,
    createdAt: daysAgo(spec.publishedDaysAgo + 6 + lag),
    updatedAt: daysAgo(Math.max(0, spec.publishedDaysAgo - 1)),
    article,
    views,
    completions: Math.round(views * 0.28),
  };
}

export function buildPatterns(): StoredPattern[] {
  return DESIGNS.flatMap((spec, i) =>
    (spec.locales ?? (['ar', 'en'] as const)).map((locale) => buildPattern(spec, i, locale)),
  );
}

/** The fixture pattern for a design key and locale, e.g. `patternByKey('ellie-elephant', 'ar')`. */
export function designIndexOf(key: string): number {
  return DESIGNS.findIndex((d) => d.key === key);
}
