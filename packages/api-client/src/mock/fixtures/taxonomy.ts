import { CATEGORY_BASE, TAG_BASE, uuid } from '../ids.ts';
import { mediaIdOf, type PhotoKey } from './photos.ts';

export interface StoredCategory {
  id: string;
  slug: string;
  name: { ar: string; en: string };
  description: { ar: string; en: string } | null;
  coverMediaId: string | null;
  sortOrder: number;
}

export interface StoredTag {
  id: string;
  slug: string;
  name: { ar: string; en: string };
}

const CATEGORY_SPECS = [
  {
    key: 'animals',
    slug: 'amigurumi-animals',
    ar: 'حيوانات أميجورومي',
    en: 'Amigurumi animals',
    descAr: 'فيلة وأرانب وديوك وسلاحف صغيرة تُحاك دورة بعد دورة بغرز مفردة.',
    descEn:
      'Elephants, bunnies, roosters and little turtles worked round by round in single crochet.',
    cover: 'elephant',
  },
  {
    key: 'dolls',
    slug: 'dolls',
    ar: 'دمى',
    en: 'Dolls',
    descAr: 'دمى بوجوه مطرزة وثياب صغيرة وشعر من الخيوط.',
    descEn: 'Dolls with embroidered faces, tiny clothes and yarn hair.',
    cover: 'lumi',
  },
  {
    key: 'baskets',
    slug: 'baskets',
    ar: 'سلال',
    en: 'Baskets',
    descAr: 'سلال كروشيه للتخزين والزينة، بعضها على شكل حيوانات.',
    descEn: 'Crochet baskets for storage and decoration, some shaped like animals.',
    cover: 'basket',
  },
  {
    key: 'brooches',
    slug: 'brooches',
    ar: 'بروشات',
    en: 'Brooches',
    descAr: 'قطع صغيرة تنجز في أمسية واحدة وتصلح هدية.',
    descEn: 'Small pieces you can finish in one evening, ideal as gifts.',
    cover: 'brooch',
  },
  {
    key: 'baby',
    slug: 'baby-and-rattles',
    ar: 'أطفال وخشخيشات',
    en: 'Baby & rattles',
    descAr: 'ألعاب ناعمة وخشخيشات آمنة لليدين الصغيرتين.',
    descEn: 'Soft toys and rattles made for small hands.',
    cover: 'bear',
  },
  {
    key: 'accessories',
    slug: 'accessories',
    ar: 'إكسسوارات',
    en: 'Accessories',
    descAr: 'ميداليات وأربطة شعر وقطع ملوّنة للاستعمال اليومي.',
    descEn: 'Keyrings, headbands and colourful pieces for everyday use.',
    cover: 'annie',
  },
] as const satisfies readonly {
  key: string;
  slug: string;
  ar: string;
  en: string;
  descAr: string;
  descEn: string;
  cover: PhotoKey;
}[];

export type CategoryKey = (typeof CATEGORY_SPECS)[number]['key'];

export function categoryIdOf(key: CategoryKey): string {
  return uuid(CATEGORY_BASE + CATEGORY_SPECS.findIndex((c) => c.key === key));
}

export function buildCategories(): StoredCategory[] {
  return CATEGORY_SPECS.map((c, i) => ({
    id: uuid(CATEGORY_BASE + i),
    slug: c.slug,
    name: { ar: c.ar, en: c.en },
    description: { ar: c.descAr, en: c.descEn },
    coverMediaId: mediaIdOf(c.cover),
    sortOrder: i,
  }));
}

const TAG_SPECS = [
  { key: 'beginner-friendly', ar: 'مناسب للمبتدئات', en: 'Beginner friendly' },
  { key: 'quick', ar: 'سريع الإنجاز', en: 'Quick make' },
  { key: 'gift', ar: 'فكرة هدية', en: 'Gift idea' },
  { key: 'kids', ar: 'للأطفال', en: 'For kids' },
  { key: 'baby-safe', ar: 'آمن للرضّع', en: 'Baby safe' },
  { key: 'home-decor', ar: 'ديكور المنزل', en: 'Home decor' },
  { key: 'colourwork', ar: 'ألوان متعددة', en: 'Colourwork' },
  { key: 'scrap-yarn', ar: 'بقايا الخيوط', en: 'Scrap yarn' },
  { key: 'spring', ar: 'الربيع', en: 'Spring' },
  { key: 'no-sewing', ar: 'بلا خياطة', en: 'Little sewing' },
] as const;

export type TagKey = (typeof TAG_SPECS)[number]['key'];

export function tagIdOf(key: TagKey): string {
  return uuid(TAG_BASE + TAG_SPECS.findIndex((t) => t.key === key));
}

export function buildTags(): StoredTag[] {
  return TAG_SPECS.map((t, i) => ({
    id: uuid(TAG_BASE + i),
    slug: t.key,
    name: { ar: t.ar, en: t.en },
  }));
}
