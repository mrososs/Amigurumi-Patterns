/**
 * Typed register of the photographs and brand files used by the product, mirroring docs/design/ASSETS.md.
 *
 * The files live in the git-ignored `assets-private/` folder, which both Vite apps serve as their public directory,
 * so `assets-private/photos/ellie-elephant.jpg` is available at `/photos/ellie-elephant.jpg`.
 * A fresh clone has no files: <PhotoImage> then shows a clearly labelled placeholder instead of a broken image.
 *
 * Nothing with status `blocked` may ever appear in a release build (enforced by a test).
 */
export type AssetStatus = 'confirmed' | 'pending-confirmation' | 'licence-check' | 'blocked';

export interface AssetEntry {
  /** Public URL path. */
  src: string;
  alt: { ar: string; en: string };
  status: AssetStatus;
  /** CSS object-position that keeps the subject framed in card crops. */
  focus?: string;
}

const photo = (
  file: string,
  en: string,
  ar: string,
  status: AssetStatus = 'pending-confirmation',
  focus = '50% 45%',
): AssetEntry => ({ src: `/photos/${file}`, alt: { en, ar }, status, focus });

export const assets = {
  brand: {
    mascot: {
      src: '/brand/mascot.png',
      alt: {
        en: 'Arabic Amigurumi mascot holding a crochet hook',
        ar: 'شخصية أميجورومي تحمل إبرة كروشيه',
      },
      status: 'pending-confirmation',
    },
    wordmark: {
      src: '/brand/wordmark-ar.png',
      alt: { en: 'Arabic Amigurumi Patterns wordmark', ar: 'شعار باترونات أميجورومي' },
      status: 'pending-confirmation',
    },
    lockup: {
      src: '/brand/lockup-cable.jpg',
      alt: {
        en: 'Arabic Amigurumi Patterns logo on knitted texture',
        ar: 'شعار باترونات أميجورومي على نسيج مجدول',
      },
      status: 'pending-confirmation',
    },
  },
  photos: {
    elephant: photo(
      'ellie-elephant.jpg',
      'Ellie the elephant amigurumi',
      'فيلة إيلي من الأميجورومي',
    ),
    rooster: photo('cozy-rooster.jpg', 'Cozy rooster amigurumi', 'ديك أميجورومي دافئ'),
    annie: photo(
      'anne-shirley-medallion.jpg',
      'Anne Shirley medallion',
      'ميدالية آن شيرلي',
      'licence-check',
    ),
    turtles: photo(
      'little-ninja-turtles.jpg',
      'Little ninja turtles',
      'سلاحف النينجا الصغيرة',
      'licence-check',
    ),
    bunny: photo('sweet-bunny.jpg', 'Sweet bunny amigurumi', 'أرنب أميجورومي لطيف'),
    lumi: photo('lumi-baby-doll.jpg', 'Lumi the baby doll', 'لومي الدمية الصغيرة'),
    bear: photo(
      'honey-bear-rattle.jpg',
      'Honey bear rattle',
      'خشخيشة الدب العسلي',
      'licence-check',
    ),
    basket: photo('basket-1.jpg', 'Crocheted basket', 'سلة كروشيه'),
    basketBunny: photo('basket-bunny.jpg', 'Bunny basket', 'سلة على شكل أرنب'),
    basketLamb: photo('basket-lamb.jpg', 'Lamb basket', 'سلة على شكل خروف'),
    brooch: photo('brooch-1.jpg', 'Crocheted brooch', 'بروش كروشيه'),
    cars: photo('brooch-cars.jpg', 'Two crocheted car brooches', 'بروشان على شكل سيارتين'),
    step: photo('step-1.jpg', 'Crochet step photo', 'صورة خطوة كروشيه'),
    colorwork: photo('step-colorwork.jpg', 'Colourwork close-up', 'لقطة قريبة للألوان'),
    chick: photo('chick-bonnet.jpg', 'Chick in a bonnet', 'كتكوت بقبعة'),
    dollHat: photo('doll-yellow-hat.jpg', 'Doll in a yellow hat', 'دمية بقبعة صفراء'),
    texture: photo('cable-texture.jpg', 'Colourwork texture', 'نسيج ملوّن'),
  },
  onboarding: {
    a: {
      src: '/onboarding/cutout-a.png',
      alt: { en: 'Amigurumi character', ar: 'شخصية أميجورومي' },
      status: 'pending-confirmation',
    },
    b: {
      src: '/onboarding/cutout-b.png',
      alt: { en: 'Amigurumi character', ar: 'شخصية أميجورومي' },
      status: 'pending-confirmation',
    },
    c: {
      src: '/onboarding/cutout-c.png',
      alt: { en: 'Amigurumi character', ar: 'شخصية أميجورومي' },
      status: 'pending-confirmation',
    },
    d: {
      src: '/onboarding/cutout-d.png',
      alt: { en: 'Amigurumi character', ar: 'شخصية أميجورومي' },
      status: 'pending-confirmation',
    },
  },
} as const satisfies Record<string, Record<string, AssetEntry>>;

export function allAssets(): AssetEntry[] {
  const groups: Record<string, Record<string, AssetEntry>> = assets;
  return Object.values(groups).flatMap((group) => Object.values(group));
}

/** Assets that must never ship. Today none is referenced; the watermarked hero is deliberately absent. */
export const RELEASE_BLOCKED_STATUSES: readonly AssetStatus[] = ['blocked'];
