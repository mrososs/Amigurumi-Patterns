import type { LocaleCode } from '@amigurumi/localization';
import { adminMediaUrl } from './media-url.ts';

interface Variant {
  width: number;
  url: string;
}

/** Every image URL shown by the dashboard goes through `adminMediaUrl` (draft media needs the same-origin cookie). */

/** Smallest delivery variant that is at least `minWidth` wide, else the largest one. */
export function pickVariant(variants: readonly Variant[], minWidth: number): Variant | null {
  if (variants.length === 0) return null;
  const sorted = [...variants].sort((a, b) => a.width - b.width);
  return sorted.find((v) => v.width >= minWidth) ?? sorted[sorted.length - 1] ?? null;
}

export function variantUrl(variants: readonly Variant[], minWidth: number): string | null {
  const picked = pickVariant(variants, minWidth);
  return picked ? adminMediaUrl(picked.url) : null;
}

/** `srcset` string for the delivery variants. */
export function variantSrcset(variants: readonly Variant[]): string {
  return [...variants]
    .sort((a, b) => a.width - b.width)
    .map((v) => `${adminMediaUrl(v.url)} ${v.width}w`)
    .join(', ');
}

/** Alt text in the interface language, falling back to the other language, then to `fallback`. */
export function altFor(
  alt: { ar?: string | undefined; en?: string | undefined },
  locale: LocaleCode,
  fallback = '',
): string {
  const primary = locale === 'ar' ? alt.ar : alt.en;
  const secondary = locale === 'ar' ? alt.en : alt.ar;
  if (primary?.trim()) return primary;
  if (secondary?.trim()) return secondary;
  return fallback;
}
