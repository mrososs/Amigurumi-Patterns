import type { LicenseStatus, MediaAsset } from '@amigurumi/contracts';
import { MEDIA_BASE, uuid, MOCK_IDS } from '../ids.ts';

/**
 * Mirror of `assets.photos` in `packages/ui/src/assets.ts` (the api-client cannot depend on the UI package).
 * The files live in the git-ignored `assets-private/photos` folder and are served by Vite at `/photos/<file>`.
 * Statuses follow docs/design/ASSETS.md. Dimensions are the real pixel sizes of those files.
 */
export interface PhotoSpec {
  file: string;
  width: number;
  height: number;
  bytes: number;
  status: LicenseStatus;
  source: string;
  notes: string | null;
  alt: { ar: string; en: string };
}

const CLIENT = 'Client blog';
const ARAB = 'arabamigurumi.com';

export const PHOTOS = {
  elephant: {
    file: 'ellie-elephant.jpg',
    width: 645,
    height: 730,
    bytes: 110744,
    status: 'pending-confirmation',
    source: ARAB,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Ellie the elephant amigurumi', ar: 'فيلة إيلي من الأميجورومي' },
  },
  rooster: {
    file: 'cozy-rooster.jpg',
    width: 584,
    height: 730,
    bytes: 74206,
    status: 'pending-confirmation',
    source: ARAB,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Cozy rooster amigurumi', ar: 'ديك أميجورومي دافئ' },
  },
  annie: {
    file: 'anne-shirley-medallion.jpg',
    width: 546,
    height: 730,
    bytes: 68351,
    status: 'licence-check',
    source: ARAB,
    notes: 'Depicts a third-party character. Confirm the client may publish patterns for it.',
    alt: { en: 'Anne Shirley medallion', ar: 'ميدالية آن شيرلي' },
  },
  turtles: {
    file: 'little-ninja-turtles.jpg',
    width: 548,
    height: 730,
    bytes: 78517,
    status: 'licence-check',
    source: ARAB,
    notes: 'Trademarked characters. Confirm the client may publish patterns for them.',
    alt: { en: 'Little ninja turtles', ar: 'سلاحف النينجا الصغيرة' },
  },
  bunny: {
    file: 'sweet-bunny.jpg',
    width: 585,
    height: 730,
    bytes: 110479,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Sweet bunny amigurumi', ar: 'أرنب أميجورومي لطيف' },
  },
  lumi: {
    file: 'lumi-baby-doll.jpg',
    width: 548,
    height: 730,
    bytes: 62419,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Lumi the baby doll', ar: 'لومي الدمية الصغيرة' },
  },
  bear: {
    file: 'honey-bear-rattle.jpg',
    width: 672,
    height: 730,
    bytes: 64700,
    status: 'licence-check',
    source: CLIENT,
    notes: 'Licensed character likeness. Confirm before publishing.',
    alt: { en: 'Honey bear rattle', ar: 'خشخيشة الدب العسلي' },
  },
  basket: {
    file: 'basket-1.jpg',
    width: 575,
    height: 730,
    bytes: 106831,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Crocheted basket', ar: 'سلة كروشيه' },
  },
  basketBunny: {
    file: 'basket-bunny.jpg',
    width: 552,
    height: 730,
    bytes: 71494,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Bunny basket', ar: 'سلة على شكل أرنب' },
  },
  basketLamb: {
    file: 'basket-lamb.jpg',
    width: 549,
    height: 730,
    bytes: 63416,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Lamb basket', ar: 'سلة على شكل خروف' },
  },
  brooch: {
    file: 'brooch-1.jpg',
    width: 726,
    height: 730,
    bytes: 97996,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Crocheted brooch', ar: 'بروش كروشيه' },
  },
  cars: {
    file: 'brooch-cars.jpg',
    width: 788,
    height: 730,
    bytes: 89838,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Two crocheted car brooches', ar: 'بروشان على شكل سيارتين' },
  },
  step: {
    file: 'step-1.jpg',
    width: 731,
    height: 730,
    bytes: 133314,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Crochet step photo', ar: 'صورة خطوة كروشيه' },
  },
  colorwork: {
    file: 'step-colorwork.jpg',
    width: 730,
    height: 730,
    bytes: 104995,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Client-owned, no written confirmation yet. Prototype only.',
    alt: { en: 'Colourwork close-up', ar: 'لقطة قريبة للألوان' },
  },
  chick: {
    file: 'chick-bonnet.jpg',
    width: 581,
    height: 730,
    bytes: 114696,
    status: 'pending-confirmation',
    source: 'Unknown',
    notes: 'Not listed in the design record; confirm the source.',
    alt: { en: 'Chick in a bonnet', ar: 'كتكوت بقبعة' },
  },
  dollHat: {
    file: 'doll-yellow-hat.jpg',
    width: 546,
    height: 730,
    bytes: 61483,
    status: 'pending-confirmation',
    source: 'Unknown',
    notes: 'Not listed in the design record; confirm the source.',
    alt: { en: 'Doll in a yellow hat', ar: 'دمية بقبعة صفراء' },
  },
  texture: {
    file: 'cable-texture.jpg',
    width: 1200,
    height: 345,
    bytes: 50673,
    status: 'pending-confirmation',
    source: CLIENT,
    notes: 'Colourwork close-up used as a texture.',
    alt: { en: 'Colourwork texture', ar: 'نسيج ملوّن' },
  },
  /** The only `blocked` asset. No pattern may reference it; it exists to demo the badge in the media library. */
  watermarkedHero: {
    file: 'BLOCKED-badr-anis-hero-watermarked.jpg',
    width: 546,
    height: 730,
    bytes: 92799,
    status: 'blocked',
    source: CLIENT,
    notes: 'Carries another maker watermark. Must not ship. Replace with a clean original.',
    alt: { en: 'Badr and Anis hero (watermarked)', ar: 'بدر وأنيس (عليها علامة مائية)' },
  },
} as const satisfies Record<string, PhotoSpec>;

export type PhotoKey = keyof typeof PHOTOS;

const KEYS = Object.keys(PHOTOS) as PhotoKey[];

/** Stable media id for a photo key. */
export function mediaIdOf(key: PhotoKey): string {
  return uuid(MEDIA_BASE + KEYS.indexOf(key));
}

export const WIDTHS = [480, 960, 1440] as const;

export function buildMediaAsset(key: PhotoKey, createdAt: string): MediaAsset {
  const p: PhotoSpec = PHOTOS[key];
  const url = `/photos/${p.file}`;
  return {
    id: mediaIdOf(key),
    fileName: p.file,
    mimeType: 'image/jpeg',
    bytes: p.bytes,
    width: p.width,
    height: p.height,
    variants: WIDTHS.map((width) => ({ width, url: absoluteUrl(url) })),
    altText: { ar: p.alt.ar, en: p.alt.en },
    license: { status: p.status, source: p.source, notes: p.notes },
    usageCount: 0,
    uploadedByAdminId: MOCK_IDS.owner,
    createdAt,
  };
}

/**
 * The contract requires absolute URLs (`z.url()`), while the photos are served by the app itself at `/photos/...`.
 * A fixed fake origin would not load, so use the page origin when a browser exists and a stable placeholder host in
 * tests and SSR (the URL is irrelevant there).
 */
export function absoluteUrl(path: string): string {
  const origin =
    typeof location !== 'undefined' && location.origin.startsWith('http')
      ? location.origin
      : 'http://localhost';
  return `${origin}${path}`;
}

export function allPhotoKeys(): PhotoKey[] {
  return [...KEYS];
}
