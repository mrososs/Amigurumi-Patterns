import { isSafeUrl } from '@amigurumi/article-schema';

/**
 * Turns what an author typed into an absolute URL: adds `https://` to a bare domain and `mailto:` to a bare
 * e-mail address. Everything else is returned trimmed; `isSafeUrl` then decides.
 */
export function normalizeLinkInput(value: string): string {
  const text = value.trim();
  if (text === '' || /^[a-z][a-z0-9+.-]*:/iu.test(text)) return text;
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/u.test(text)) return `mailto:${text}`;
  if (/^[^\s/]+\.[a-z]{2,}(?:[/?#].*)?$/iu.test(text)) return `https://${text}`;
  return text;
}

export type LinkProblem = 'empty' | 'unsafe';

/** `null` when the (normalised) value may be stored as a link. */
export function linkProblem(value: string): LinkProblem | null {
  const text = normalizeLinkInput(value);
  if (text === '') return 'empty';
  return isSafeUrl(text) ? null : 'unsafe';
}
