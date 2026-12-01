/**
 * What a RELEASE build (`MOBILE_RELEASE_BUILD=1`, the client demo APK) copies out of the git-ignored `assets-private/`
 * folder. Imported by `vite.config.ts`; `releaseAssets.test.ts` fails if production code uses a design photograph
 * that is not listed here (it would show as a broken placeholder in the APK).
 *
 * Everything else in the private folder, and the file marked BLOCKED (third-party watermark), never ships. The listed
 * photographs are client-owned with licence still pending-confirmation: fine for the private client demo, replace or
 * confirm them before any public release (docs/integration/REMAINING-BLOCKERS.md).
 */
export const RELEASE_FOLDERS: readonly string[] = ['brand', 'onboarding'];

/** Design photographs the app chrome uses: splash and home-hero texture, floating photos on the onboarding scenes. */
export const RELEASE_PHOTOS: readonly string[] = [
  'cable-texture.jpg',
  'cozy-rooster.jpg',
  'anne-shirley-medallion.jpg',
  'brooch-cars.jpg',
  'chick-bonnet.jpg',
  'basket-bunny.jpg',
  'basket-lamb.jpg',
  'doll-yellow-hat.jpg',
];
