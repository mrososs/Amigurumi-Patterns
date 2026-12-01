import { safeParseArticle, type ArticleDocument } from '@amigurumi/article-schema';

export type ParsedArticle =
  | { ok: true; article: ArticleDocument }
  | { ok: false; issues: { path: string; message: string }[] };

/**
 * Validate untrusted article JSON before it reaches the renderer. A document that fails is never partially
 * rendered: callers show an "article unavailable" state instead.
 */
export function parseForRender(input: unknown): ParsedArticle {
  const result = safeParseArticle(input);
  if (result.success) return { ok: true, article: result.data };
  return {
    ok: false,
    issues: result.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
  };
}
