import type { MediaRef } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';

export interface CoverProps {
  src: string | null;
  srcset: string | undefined;
  alt: string;
}

/** `img` attributes for an API media reference: smallest variant as `src`, all variants as `srcset`. */
export function coverProps(
  media: MediaRef | null | undefined,
  locale: LocaleCode,
  fallbackAlt: string,
): CoverProps {
  if (!media) return { src: null, srcset: undefined, alt: fallbackAlt };
  const variants = [...media.variants].sort((a, b) => a.width - b.width);
  const first = variants[0];
  const other: LocaleCode = locale === 'ar' ? 'en' : 'ar';
  return {
    src: first ? first.url : null,
    srcset:
      variants.length > 1 ? variants.map((v) => `${v.url} ${v.width}w`).join(', ') : undefined,
    alt: media.altText[locale] || media.altText[other] || fallbackAlt,
  };
}
