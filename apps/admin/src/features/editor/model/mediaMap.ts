import type { MediaRef } from '@amigurumi/contracts';
import { adminMediaUrl } from '../../../shared/media-url.ts';
import { variantUrl } from '../../../shared/media.ts';

interface Variant {
  width: number;
  url: string;
}

/**
 * Draft media is readable with the admin cookie only, and the cookie is sent same-origin only. Every delivery URL the
 * dashboard shows therefore goes through `adminMediaUrl`, which moves API media URLs onto the dashboard's API origin.
 * `base` overrides the configured API origin (tests).
 */
export function adminVariants<T extends Variant>(variants: readonly T[], base?: string): T[] {
  return variants.map((variant) => ({ ...variant, url: adminMediaUrl(variant.url, base) }));
}

/** A media map whose delivery URLs are safe to use as image sources in the dashboard (editor and preview). */
export function withAdminUrls(
  media: Readonly<Record<string, MediaRef>>,
  base?: string,
): Record<string, MediaRef> {
  const out: Record<string, MediaRef> = {};
  for (const [id, ref] of Object.entries(media)) {
    const [first, ...rest] = adminVariants(ref.variants, base);
    out[id] = first ? { ...ref, variants: [first, ...rest] } : ref;
  }
  return out;
}

/** The delivery URL (admin origin) of the smallest variant that is at least `minWidth` wide, else the largest. */
export function deliveryUrl(
  variants: readonly Variant[] | undefined,
  minWidth: number,
  base?: string,
): string | null {
  const url = variantUrl(variants ?? [], minWidth);
  return url === null ? null : adminMediaUrl(url, base);
}
