import { safeParseArticle, type ArticleDocument } from '@amigurumi/article-schema';
import type { ArticleCandidate } from './toArticle.ts';

export type IssueCode =
  | 'empty'
  | 'image_alt'
  | 'image_media'
  | 'link_unsafe'
  | 'heading_level'
  | 'duplicate_id'
  | 'block_id'
  | 'text_too_long'
  | 'too_many'
  | 'unknown'
  | 'invalid';

export interface ArticleIssue {
  code: IssueCode;
  /** Nearest block that carries an id, so the UI can scroll to it. */
  blockId: string | null;
  /** Dotted path into the document, for support and tests. */
  path: string;
}

export type ArticleCheck =
  | { valid: true; article: ArticleDocument; issues: [] }
  | { valid: false; article: null; issues: ArticleIssue[] };

type Segment = string | number;

function nearestBlockId(root: unknown, path: readonly Segment[]): string | null {
  let node: unknown = root;
  let found: string | null = null;
  for (const segment of path) {
    if (typeof node !== 'object' || node === null) break;
    node = (node as Record<Segment, unknown>)[segment];
    const id = (node as { attrs?: { id?: unknown } } | null)?.attrs?.id;
    if (typeof id === 'string') found = id;
  }
  return found;
}

function classify(
  path: readonly Segment[],
  issue: { code: string; message: string },
): { code: IssueCode; blockId?: string } {
  const last = path[path.length - 1];
  const duplicate = /^Duplicate block id (\S+)$/u.exec(issue.message);
  if (duplicate?.[1]) return { code: 'duplicate_id', blockId: duplicate[1] };
  if (last === 'alt') return { code: 'image_alt' };
  if (last === 'mediaId') return { code: 'image_media' };
  if (last === 'href') return { code: 'link_unsafe' };
  if (last === 'level') return { code: 'heading_level' };
  if (last === 'id') return { code: 'block_id' };
  if (last === 'text' && issue.code === 'too_big') return { code: 'text_too_long' };
  if (path.length === 2 && path[0] === 'content' && path[1] === 'content') return { code: 'empty' };
  if (issue.code === 'too_big') return { code: 'too_many' };
  if (issue.code === 'unrecognized_keys' || last === 'type') return { code: 'unknown' };
  return { code: 'invalid' };
}

/**
 * Validates an editor document with the shared schema (the same check the API runs on write).
 * Issues are de-duplicated per (code, block) and carry the block id for "go to block".
 */
export function checkArticle(candidate: ArticleCandidate): ArticleCheck {
  const result = safeParseArticle(candidate);
  if (result.success) return { valid: true, article: result.data, issues: [] };

  const seen = new Set<string>();
  const issues: ArticleIssue[] = [];
  for (const issue of result.error.issues) {
    const path = issue.path as Segment[];
    const { code, blockId } = classify(path, issue);
    const block = blockId ?? nearestBlockId(candidate, path);
    const key = `${code}:${block ?? path.join('.')}`;
    if (seen.has(key)) continue;
    seen.add(key);
    issues.push({ code, blockId: block, path: path.join('.') });
  }
  return { valid: false, article: null, issues };
}
