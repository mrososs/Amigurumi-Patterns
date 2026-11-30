import { describe, expect, it } from 'vitest';
import {
  CategorySchema,
  CreatePatternRequestSchema,
  MediaRefSchema,
  PatternDetailSchema,
  routes,
  type CategoryList,
} from './index.ts';
import { article, paragraph } from '@amigurumi/article-schema';

const ID = '0197a1f0-0000-7000-8000-000000000001';
const NOW = '2026-11-30T12:00:00.000Z';

const media = {
  id: ID,
  width: 960,
  height: 1200,
  variants: [{ width: 480, url: 'https://cdn.example.test/a.webp' }],
  placeholder: null,
  altText: {},
};
const category = {
  id: ID,
  slug: 'animals',
  name: { ar: 'حيوانات', en: 'Animals' },
  description: null,
  coverMediaId: null,
  sortOrder: 0,
  patternCount: 3,
};

describe('contract update 1: additive, optional fields', () => {
  it('MediaRef accepts an optional licence status and rejects unknown values', () => {
    expect(MediaRefSchema.safeParse(media).success).toBe(true);
    expect(MediaRefSchema.safeParse({ ...media, licenseStatus: 'blocked' }).success).toBe(true);
    expect(MediaRefSchema.safeParse({ ...media, licenseStatus: 'maybe' }).success).toBe(false);
  });

  it('Category accepts an optional resolved cover (nullable)', () => {
    expect(CategorySchema.safeParse(category).success).toBe(true);
    expect(CategorySchema.safeParse({ ...category, cover: null }).success).toBe(true);
    expect(CategorySchema.safeParse({ ...category, cover: media }).success).toBe(true);
    expect(CategorySchema.safeParse({ ...category, cover: { id: 'x' } }).success).toBe(false);
  });

  it('PatternDetail accepts `favorited` but does not require it', () => {
    const detail = {
      id: ID,
      slug: 'ellie',
      locale: 'en',
      title: 'Ellie',
      summary: '',
      coverMediaId: null,
      categoryId: ID,
      tagIds: [],
      difficulty: 'easy',
      readingMinutes: 1,
      designer: { name: 'N', url: null },
      credits: [],
      protected: false,
      status: 'published',
      publishedAt: NOW,
      updatedAt: NOW,
      cover: null,
      category,
      tags: [],
      article: article([paragraph('p1', 'Hello')]),
      media: {},
    };
    expect(PatternDetailSchema.safeParse(detail).success).toBe(true);
    expect(PatternDetailSchema.safeParse({ ...detail, favorited: true }).success).toBe(true);
    expect(PatternDetailSchema.safeParse({ ...detail, favorited: 'yes' }).success).toBe(false);
  });
});

describe('contract update 1: link schemes', () => {
  const base = {
    slug: 'ellie',
    locale: 'en',
    title: 'Ellie',
    summary: '',
    coverMediaId: null,
    categoryId: ID,
    tagIds: [],
    difficulty: 'easy',
    credits: [],
    protected: false,
    article: article([paragraph('p1', 'Hello')]),
  } as const;

  it.each(['javascript:alert(1)', 'ftp://example.test/file', 'data:text/html,x'])(
    'rejects %s as a designer link',
    (url) => {
      const result = CreatePatternRequestSchema.safeParse({
        ...base,
        designer: { name: 'N', url },
      });
      expect(result.success).toBe(false);
    },
  );

  it('still accepts https and http designer links and null', () => {
    for (const url of ['https://www.arabamigurumi.com/', 'http://example.test/', null]) {
      const result = CreatePatternRequestSchema.safeParse({
        ...base,
        designer: { name: 'N', url },
      });
      expect(result.success, String(url)).toBe(true);
    }
  });

  it('applies the same rule to source credits', () => {
    const bad = {
      ...base,
      designer: { name: 'N', url: null },
      credits: [{ label: 'x', url: 'javascript:1' }],
    };
    expect(CreatePatternRequestSchema.safeParse(bad).success).toBe(false);
  });
});

describe('contract update 1: typed list responses', () => {
  it('gives list operations real item types (compile-time check)', () => {
    // If ListResult regresses to `z.ZodType`, `items[0]?.slug` stops compiling.
    const items: CategoryList['items'] = [];
    const first = items[0];
    const slug: string | undefined = first?.slug;
    expect(slug).toBeUndefined();
    expect(routes.some((r) => r.operationId === 'listCategories')).toBe(true);
  });
});
