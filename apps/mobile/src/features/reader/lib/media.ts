import type { MediaRef } from '@amigurumi/contracts';

export interface ImageSource {
  src: string;
  srcset: string;
  alt: string;
}

/**
 * Picks the delivery variant closest to `targetWidth` (CSS px x device pixel ratio is the caller's business) and
 * builds a `srcset`, so a phone downloads the 480/960 file, not the 1440 one. Returns `null` without a usable asset.
 */
export function imageSource(
  media: MediaRef | null | undefined,
  locale: 'ar' | 'en',
  fallbackAlt: string,
  targetWidth = 960,
): ImageSource | null {
  if (!media || media.variants.length === 0) return null;
  const sorted = [...media.variants].sort((a, b) => a.width - b.width);
  const best = sorted.find((v) => v.width >= targetWidth) ?? sorted[sorted.length - 1];
  if (!best) return null;
  return {
    src: best.url,
    srcset: sorted.map((v) => `${v.url} ${v.width}w`).join(', '),
    alt: media.altText[locale] || fallbackAlt,
  };
}
