import {
  adPlacements,
  adminUsers,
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
  article,
  heading,
  orderedList,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { Db } from '../db/client.ts';
import { createPasswordHasher } from '../security/password.ts';
import { articleReadingMinutes, articleSearchText } from '../services/patterns.ts';
import { nowIso } from '../utils/ids.ts';

/**
 * SYNTHETIC DATA ONLY. Nothing here is client content: titles, text and ids are invented for development and tests.
 * Ids are fixed so tests and the frontend mock fixtures can refer to them.
 */
export const IDS = {
  owner: '0197a1f0-0000-7000-8000-00000000a001',
  editor: '0197a1f0-0000-7000-8000-00000000a002',
  analyst: '0197a1f0-0000-7000-8000-00000000a003',
  catAnimals: '0197a1f0-0000-7000-8000-00000000c001',
  catBaskets: '0197a1f0-0000-7000-8000-00000000c002',
  tagBeginner: '0197a1f0-0000-7000-8000-00000000d001',
  tagGift: '0197a1f0-0000-7000-8000-00000000d002',
  mediaCover: '0197a1f0-0000-7000-8000-00000000e001',
  mediaDraft: '0197a1f0-0000-7000-8000-00000000e002',
  published: '0197a1f0-0000-7000-8000-00000000b001',
  publishedAr: '0197a1f0-0000-7000-8000-00000000b002',
  draft: '0197a1f0-0000-7000-8000-00000000b003',
  scheduled: '0197a1f0-0000-7000-8000-00000000b004',
} as const;

/** Local/test only. Never use these credentials anywhere else. */
export const SYNTHETIC_ADMIN_PASSWORD = 'Synthetic-Admin-Pass-1';

export function syntheticArticle(kind: 'en' | 'ar', revision = 1): ArticleDocument {
  return kind === 'en'
    ? article(
        [
          heading('materials', 2, 'Materials and tools'),
          paragraph('intro', 'Cotton yarn, a 2.5 mm hook and safety eyes.'),
          heading('head', 2, 'Head'),
          orderedList('rounds', [
            ['r1', 'R1: 6 sc in a magic ring (6)'],
            ['r2', 'R2: inc in every stitch (12)'],
          ]),
        ],
        revision,
      )
    : article(
        [
          heading('materials', 2, 'الأدوات والمواد'),
          paragraph('intro', 'خيط قطني وإبرة كروشيه 2.5 ملم وعيون أمان.'),
          orderedList('rounds', [
            ['r1', '1- ست غرز في حلقة سحرية (6)'],
            ['r2', '2- تزايد في الكل (12)'],
          ]),
        ],
        revision,
      );
}

export interface SeedOptions {
  /** PBKDF2 iterations for the seeded admin passwords (keep low in tests for speed). */
  passwordIterations?: number;
  /** Set false for shared environments: a known synthetic password must never exist outside local/test. Default true. */
  includeAdmins?: boolean;
}

export async function seedSynthetic(db: Db, options: SeedOptions = {}): Promise<void> {
  const now = nowIso();
  const hasher = createPasswordHasher(options.passwordIterations ?? 100_000);
  const passwordHash = await hasher.hash(SYNTHETIC_ADMIN_PASSWORD);

  if (options.includeAdmins !== false)
    await db.insert(adminUsers).values([
      {
        id: IDS.owner,
        email: 'owner@example.test',
        passwordHash,
        displayName: 'Synthetic Owner',
        role: 'owner',
        status: 'active',
        createdAt: now,
      },
      {
        id: IDS.editor,
        email: 'editor@example.test',
        passwordHash,
        displayName: 'Synthetic Editor',
        role: 'editor',
        status: 'active',
        createdAt: now,
      },
      {
        id: IDS.analyst,
        email: 'analyst@example.test',
        passwordHash,
        displayName: 'Synthetic Analyst',
        role: 'analyst',
        status: 'active',
        createdAt: now,
      },
    ]);

  await db.insert(categories).values([
    { id: IDS.catAnimals, slug: 'animals', nameAr: 'حيوانات', nameEn: 'Animals', sortOrder: 1 },
    { id: IDS.catBaskets, slug: 'baskets', nameAr: 'سلال', nameEn: 'Baskets', sortOrder: 2 },
  ]);
  await db.insert(tags).values([
    {
      id: IDS.tagBeginner,
      slug: 'beginner-friendly',
      nameAr: 'للمبتدئات',
      nameEn: 'Beginner friendly',
    },
    { id: IDS.tagGift, slug: 'gift', nameAr: 'هدية', nameEn: 'Gift' },
  ]);

  // Media rows only. The image FILES for local development are written to R2 by scripts/seed-local.ts (generated from code,
  // see scripts/lib/synthetic-png.ts); unit tests do not need files, upload-flow tests create their own.
  await db.insert(mediaAssets).values([
    {
      id: IDS.mediaCover,
      r2Key: 'media/test/cover.png',
      fileName: 'cover.png',
      mimeType: 'image/png',
      bytes: 1000,
      width: 960,
      height: 1200,
      altEn: 'Synthetic cover',
      licenseStatus: 'confirmed',
      licenseSource: 'synthetic',
      state: 'ready',
      uploadedByAdminId: IDS.owner,
      createdAt: now,
    },
    {
      id: IDS.mediaDraft,
      r2Key: 'media/test/draft.png',
      fileName: 'draft.png',
      mimeType: 'image/png',
      bytes: 1000,
      width: 960,
      height: 1200,
      altEn: 'Synthetic draft image',
      licenseStatus: 'pending-confirmation',
      licenseSource: 'synthetic',
      state: 'ready',
      uploadedByAdminId: IDS.owner,
      createdAt: now,
    },
  ]);

  const rows = [
    {
      id: IDS.published,
      slug: 'sleepy-bunny',
      locale: 'en' as const,
      title: 'Sleepy Bunny',
      summary: 'A soft bunny worked in one piece.',
      coverMediaId: IDS.mediaCover,
      categoryId: IDS.catAnimals,
      status: 'published' as const,
      publishedAt: now,
      doc: syntheticArticle('en'),
    },
    {
      id: IDS.publishedAr,
      slug: 'arnab-nayem',
      locale: 'ar' as const,
      title: 'الأرنب النعسان',
      summary: 'أرنب ناعم يُنسج قطعة واحدة.',
      coverMediaId: IDS.mediaCover,
      categoryId: IDS.catAnimals,
      status: 'published' as const,
      publishedAt: now,
      doc: syntheticArticle('ar'),
    },
    {
      id: IDS.draft,
      slug: 'secret-draft',
      locale: 'en' as const,
      title: 'Secret Draft Pattern',
      summary: 'Not public.',
      coverMediaId: IDS.mediaDraft,
      categoryId: IDS.catBaskets,
      status: 'draft' as const,
      publishedAt: null,
      doc: syntheticArticle('en'),
    },
    {
      id: IDS.scheduled,
      slug: 'coming-soon',
      locale: 'en' as const,
      title: 'Coming Soon',
      summary: 'Scheduled.',
      coverMediaId: IDS.mediaCover,
      categoryId: IDS.catBaskets,
      status: 'scheduled' as const,
      publishedAt: null,
      doc: syntheticArticle('en'),
    },
  ];

  for (const r of rows) {
    await db.insert(patterns).values({
      id: r.id,
      slug: r.slug,
      locale: r.locale,
      title: r.title,
      summary: r.summary,
      coverMediaId: r.coverMediaId,
      categoryId: r.categoryId,
      difficulty: 'beginner',
      readingMinutes: articleReadingMinutes(r.doc),
      designerName: 'Synthetic Designer',
      designerUrl: null,
      creditsJson: JSON.stringify([{ label: 'Synthetic source', url: null }]),
      isProtected: true,
      status: r.status,
      scheduledFor:
        r.status === 'scheduled' ? new Date(Date.now() + 86_400_000).toISOString() : null,
      publishedAt: r.publishedAt,
      createdByAdminId: IDS.editor,
      createdAt: now,
      updatedAt: now,
    });
    await db.insert(patternArticles).values({
      patternId: r.id,
      revision: r.doc.revision,
      schemaVersion: r.doc.schemaVersion,
      documentJson: JSON.stringify(r.doc),
      searchText: articleSearchText(r.title, r.summary, r.doc),
      updatedAt: now,
    });
    await db.insert(patternArticleRevisions).values({
      patternId: r.id,
      revision: r.doc.revision,
      documentJson: JSON.stringify(r.doc),
      savedByAdminId: IDS.editor,
      savedAt: now,
    });
    await db.insert(patternMedia).values({ patternId: r.id, mediaId: r.coverMediaId });
  }
  await db.insert(patternTags).values([
    { patternId: IDS.published, tagId: IDS.tagBeginner },
    { patternId: IDS.published, tagId: IDS.tagGift },
    { patternId: IDS.publishedAr, tagId: IDS.tagBeginner },
  ]);

  await db.insert(adPlacements).values({
    id: '0197a1f0-0000-7000-8000-00000000f001',
    slot: 'home-between-sections',
    provider: 'admob',
    format: 'banner',
    // Google's published AdMob SAMPLE banner unit id; safe for development. No real account is connected.
    adUnitId: 'ca-app-pub-3940256099942544/6300978111',
    testMode: true,
    enabled: false,
    everyNth: null,
    reservedHeight: 100,
    updatedAt: now,
  });
}
