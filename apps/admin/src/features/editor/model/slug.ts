import { SlugSchema } from '@amigurumi/contracts';

/**
 * URL slug from a title. Keeps letters and digits of any script (Arabic titles stay Arabic),
 * lower-cases Latin, drops marks and punctuation and joins words with single hyphens.
 */
export function slugify(title: string): string {
  const cleaned = title
    .normalize('NFC')
    .toLowerCase()
    // Arabic tatweel, diacritics (harakat) and other combining marks
    .replace(/[\p{Mn}ـ]/gu, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/gu, '');
  return cleaned.slice(0, 120).replace(/-+$/u, '');
}

export type SlugProblem = 'empty' | 'invalid';

/** `null` when the slug is acceptable to the API. */
export function slugProblem(slug: string): SlugProblem | null {
  if (slug.trim().length === 0) return 'empty';
  return SlugSchema.safeParse(slug).success ? null : 'invalid';
}
