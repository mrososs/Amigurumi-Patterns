import { z } from 'zod';
import { BlockIdSchema, type ArticleDocument } from './document.ts';
import { listTextBlocks } from './text.ts';

const CONTEXT_LENGTH = 32;
/** How many characters of surrounding context must agree for a moved quote to be trusted. */
const CONTEXT_MATCH_LENGTH = 12;
/** Quotes shorter than this are never relocated across blocks: too many false matches. */
const MIN_CROSS_BLOCK_QUOTE = 6;

/**
 * Where a highlight or sticky note lives in an article.
 * `start`/`end` are UTF-16 offsets into the plain text of the text block `blockId`.
 * `quote`, `prefix` and `suffix` allow the anchor to be re-found after the article is edited.
 */
export const AnchorSchema = z
  .strictObject({
    blockId: BlockIdSchema,
    start: z.number().int().min(0),
    end: z.number().int().min(1),
    quote: z.string().min(1).max(1000),
    prefix: z.string().max(CONTEXT_LENGTH),
    suffix: z.string().max(CONTEXT_LENGTH),
    articleRevision: z.number().int().min(1),
  })
  .refine((a) => a.end > a.start && a.end - a.start === a.quote.length, {
    error: 'end - start must equal quote length',
  });
export type Anchor = z.infer<typeof AnchorSchema>;

export type ResolvedAnchor =
  | { status: 'exact'; blockId: string; start: number; end: number }
  /** Found again, in the same block or elsewhere, after the article changed. */
  | { status: 'relocated'; blockId: string; start: number; end: number }
  /** Could not be placed with confidence. Never attach to a guess. */
  | { status: 'orphaned'; reason: 'block-missing' | 'quote-missing' | 'ambiguous' };

export function createAnchor(
  article: ArticleDocument,
  blockId: string,
  start: number,
  end: number,
): Anchor | null {
  const entry = listTextBlocks(article).find((b) => b.id === blockId);
  if (!entry || start < 0 || end > entry.text.length || end <= start) return null;
  return {
    blockId,
    start,
    end,
    quote: entry.text.slice(start, end),
    prefix: entry.text.slice(Math.max(0, start - CONTEXT_LENGTH), start),
    suffix: entry.text.slice(end, end + CONTEXT_LENGTH),
    articleRevision: article.revision,
  };
}

function occurrences(haystack: string, needle: string): number[] {
  const hits: number[] = [];
  for (let i = haystack.indexOf(needle); i !== -1; i = haystack.indexOf(needle, i + 1)) {
    hits.push(i);
  }
  return hits;
}

/** A block edge (empty context) only matches another block edge; otherwise compare the nearest characters. */
function prefixAgrees(anchorPrefix: string, candidate: string): boolean {
  if (anchorPrefix === '' || candidate === '') return anchorPrefix === candidate;
  const n = Math.min(CONTEXT_MATCH_LENGTH, anchorPrefix.length, candidate.length);
  return anchorPrefix.slice(-n) === candidate.slice(-n);
}

function suffixAgrees(anchorSuffix: string, candidate: string): boolean {
  if (anchorSuffix === '' || candidate === '') return anchorSuffix === candidate;
  const n = Math.min(CONTEXT_MATCH_LENGTH, anchorSuffix.length, candidate.length);
  return anchorSuffix.slice(0, n) === candidate.slice(0, n);
}

function contextAgrees(text: string, start: number, anchor: Anchor): boolean {
  const end = start + anchor.quote.length;
  return (
    prefixAgrees(anchor.prefix, text.slice(Math.max(0, start - CONTEXT_LENGTH), start)) &&
    suffixAgrees(anchor.suffix, text.slice(end, end + CONTEXT_LENGTH))
  );
}

/**
 * Re-find an annotation in the current article.
 *
 * 1. Same block, same text at the same offsets → `exact`.
 * 2. Same block, quote still present → `relocated` when one occurrence exists or context picks exactly one.
 * 3. Otherwise search the whole article: relocated only when exactly one occurrence matches both prefix and suffix.
 * 4. Anything else → `orphaned`. The caller keeps the stored quote visible and offers "location changed".
 */
export function resolveAnchor(article: ArticleDocument, anchor: Anchor): ResolvedAnchor {
  const blocks = listTextBlocks(article);
  const home = blocks.find((b) => b.id === anchor.blockId);

  if (home && home.text.slice(anchor.start, anchor.end) === anchor.quote) {
    return { status: 'exact', blockId: home.id, start: anchor.start, end: anchor.end };
  }

  if (home) {
    const hits = occurrences(home.text, anchor.quote);
    if (hits.length === 1) {
      const start = hits[0] as number;
      return { status: 'relocated', blockId: home.id, start, end: start + anchor.quote.length };
    }
    if (hits.length > 1) {
      const agreeing = hits.filter((start) => contextAgrees(home.text, start, anchor));
      if (agreeing.length === 1) {
        const start = agreeing[0] as number;
        return { status: 'relocated', blockId: home.id, start, end: start + anchor.quote.length };
      }
      return { status: 'orphaned', reason: 'ambiguous' };
    }
  }

  if (anchor.quote.length >= MIN_CROSS_BLOCK_QUOTE) {
    const candidates: { blockId: string; start: number }[] = [];
    for (const block of blocks) {
      for (const start of occurrences(block.text, anchor.quote)) {
        if (contextAgrees(block.text, start, anchor)) candidates.push({ blockId: block.id, start });
      }
    }
    if (candidates.length === 1) {
      const c = candidates[0] as { blockId: string; start: number };
      return {
        status: 'relocated',
        blockId: c.blockId,
        start: c.start,
        end: c.start + anchor.quote.length,
      };
    }
    if (candidates.length > 1) return { status: 'orphaned', reason: 'ambiguous' };
  }

  return { status: 'orphaned', reason: home ? 'quote-missing' : 'block-missing' };
}
