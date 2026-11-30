import type { Difficulty, PatternStatus } from '@amigurumi/contracts';
import { bi, type Bi, type Lang } from './crochet.ts';
import type { PartInput } from './parts.ts';
import type { PhotoKey } from './photos.ts';
import type { CategoryKey, TagKey } from './taxonomy.ts';

/** One crochet design. Each published design yields an Arabic and an English pattern. */
export interface DesignSpec {
  key: string;
  category: CategoryKey;
  tags: TagKey[];
  difficulty: Difficulty;
  cover: PhotoKey;
  /** Extra inline photographs placed inside the article. */
  extraImages: { photo: PhotoKey; caption: Bi }[];
  title: Bi;
  summary: Bi;
  intro: [Bi, Bi];
  finish: Bi;
  sizeCm: number;
  colours: { main: Bi; accent: Bi };
  hookMm: string;
  eyes: boolean;
  parts: PartInput[];
  /** Long reader-scroll test pattern: rows are split into short lists with checkpoints and photos. */
  long?: boolean;
  designer: Bi;
  credits: { label: Bi; url: string | null }[];
  protected: boolean;
  /** Which locales exist, and the status they carry. Defaults: both, published. */
  locales?: Lang[];
  status?: PatternStatus;
  /** Days before the fixture clock when it was published (ignored for drafts). */
  publishedDaysAgo: number;
  views: number;
}

export const NADA = bi('ندى السيد', 'Nada Al-Sayed');
export const MARIAM = bi('مريم حداد', 'Mariam Haddad');
export const LAYLA = bi('ليلى منصور', 'Layla Mansour');

export const ARAB_PHOTO = {
  label: bi('الصور: arabamigurumi.com (نموذج أولي)', 'Photographs: arabamigurumi.com (prototype)'),
  url: 'https://arabamigurumi.com/',
};
export const BLOG_PHOTO = {
  label: bi('الصور: مدونة العميلة (نموذج أولي)', 'Photographs: client blog (prototype)'),
  url: null,
};
export const LICENCE_NOTE = {
  label: bi(
    'الشخصية المصوّرة قيد التحقق من الترخيص',
    'The pictured character is pending a licence check',
  ),
  url: null,
};

export const STEP = {
  photo: 'step' as const,
  caption: bi(
    'الحلقة السحرية: اسحبي الخيط حتى تنغلق الفتحة تماماً',
    'The magic ring: pull the tail until the hole closes completely',
  ),
};
export const COLOUR = {
  photo: 'colorwork' as const,
  caption: bi('تبديل الألوان عند نهاية الدورة', 'Changing colour at the end of a round'),
};
