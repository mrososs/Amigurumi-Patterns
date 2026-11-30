import {
  article as buildArticle,
  heading,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { AdminPattern, MediaAsset, MediaRef } from '@amigurumi/contracts';

export const PATTERN_ID = '0197a1f0-0000-7000-8000-000000000a01';
export const CATEGORY_ID = '0197a1f0-0000-7000-8000-000000000c01';
export const COVER_ID = '0197a1f0-0000-7000-8000-000000000b01';
export const IMAGE_ID = '0197a1f0-0000-7000-8000-000000000b02';
export const BLOCKED_ID = '0197a1f0-0000-7000-8000-000000000b03';
export const CHECK_ID = '0197a1f0-0000-7000-8000-000000000b04';
const NOW = '2026-11-30T10:00:00.000Z';

export function mediaRef(id: string, width = 960, height = 720): MediaRef {
  return {
    id,
    width,
    height,
    variants: [
      { width: 480, url: `https://media.example/${id}-480.webp` },
      { width: 960, url: `https://media.example/${id}-960.webp` },
    ],
    placeholder: null,
    altText: { en: 'A crochet photo' },
  };
}

export function mediaAsset(
  id: string,
  status: MediaAsset['license']['status'] = 'confirmed',
): MediaAsset {
  return {
    id,
    fileName: `${id.slice(-4)}.jpg`,
    mimeType: 'image/jpeg',
    bytes: 1000,
    width: 960,
    height: 720,
    variants: mediaRef(id).variants,
    altText: { en: 'A crochet photo' },
    license: { status, source: 'own', notes: null },
    usageCount: 0,
    uploadedByAdminId: '0197a1f0-0000-7000-8000-000000000d01',
    createdAt: NOW,
  };
}

export function sampleArticle(revision = 1): ArticleDocument {
  return buildArticle(
    [heading('materials', 2, 'Materials'), paragraph('intro', 'R1: 6 sc in a magic ring')],
    revision,
  );
}

export function samplePattern(overrides: Partial<AdminPattern> = {}): AdminPattern {
  return {
    id: PATTERN_ID,
    slug: 'badr-and-anis',
    locale: 'en',
    title: 'Badr and Anis',
    summary: 'Two little crochet friends.',
    coverMediaId: COVER_ID,
    categoryId: CATEGORY_ID,
    tagIds: [],
    difficulty: 'easy',
    readingMinutes: 1,
    designer: { name: 'Hadeel', url: null },
    credits: [],
    protected: true,
    status: 'draft',
    publishedAt: null,
    updatedAt: NOW,
    cover: mediaRef(COVER_ID),
    article: sampleArticle(1),
    media: { [COVER_ID]: mediaRef(COVER_ID) },
    scheduledFor: null,
    createdByAdminId: '0197a1f0-0000-7000-8000-000000000d01',
    createdAt: NOW,
    ...overrides,
  };
}
