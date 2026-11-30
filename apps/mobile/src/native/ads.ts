/**
 * Advertising (AdMob native placements).
 *
 * REAL IMPLEMENTATION (later task, must be tested on an Android device): a Capacitor AdMob plugin. Ads are native,
 * always labelled, never placed inside instructions, over the audio player, notes or navigation, and always reserve a
 * fixed height so the article never shifts (design S07). Ad-free accounts skip loading entirely.
 *
 * The web fallback shows nothing and reports `supported: false`; there is no fake ad content in the reader.
 */
export type AdPlacement = 'reader-between-sections' | 'home-feed';

export interface AdSlot {
  placement: AdPlacement;
  /** Height in px reserved for the slot (no layout shift). */
  reservedHeight: number;
  /** True only for a clearly labelled sample (never for real traffic). */
  isSample: boolean;
}

export interface AdService {
  readonly supported: boolean;
  initialize(): Promise<void>;
  /** The slot to reserve for a placement, or `null` when ads are off or unsupported. */
  slotFor(placement: AdPlacement): AdSlot | null;
}

export function createWebAds(): AdService {
  return {
    supported: false,
    initialize: () => Promise.resolve(),
    slotFor: () => null,
  };
}
