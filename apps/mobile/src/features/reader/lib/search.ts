import { listTextBlocks, type ArticleDocument } from '@amigurumi/article-schema';

/** Arabic harakat, Quranic marks and the dagger alef: pronunciation marks, not letters. */
function isArabicMark(code: number): boolean {
  return (
    (code >= 0x064b && code <= 0x065f) ||
    code === 0x0670 ||
    (code >= 0x06d6 && code <= 0x06dc) ||
    (code >= 0x06df && code <= 0x06e8) ||
    (code >= 0x06ea && code <= 0x06ed)
  );
}

const TATWEEL = 0x0640;

/** Folds one character to its search form. Returns '' for characters that are ignored. */
function foldChar(ch: string): string {
  const code = ch.codePointAt(0) ?? 0;
  if (isArabicMark(code) || code === TATWEEL) return '';
  switch (ch) {
    case 'آ': // آ
    case 'أ': // أ
    case 'إ': // إ
    case 'ٱ': // ٱ
      return 'ا'; // ا
    case 'ى': // ى (alef maqsura)
    case 'ی': // ی (Persian yeh)
      return 'ي'; // ي
    default:
      break;
  }
  // Arabic-Indic and Eastern Arabic-Indic digits to Western digits
  if (code >= 0x0660 && code <= 0x0669) return String(code - 0x0660);
  if (code >= 0x06f0 && code <= 0x06f9) return String(code - 0x06f0);
  if (/\s/u.test(ch)) return ' ';
  // Latin: lower case and drop accents (é → e)
  const decomposed = ch.toLowerCase().normalize('NFD');
  let out = '';
  for (const part of decomposed) {
    const c = part.codePointAt(0) ?? 0;
    if (c >= 0x0300 && c <= 0x036f) continue;
    out += part;
  }
  return out;
}

export interface Folded {
  /** The text in its search form. */
  text: string;
  /** For every character of `text`: where it starts in the original string (UTF-16 offset). */
  starts: number[];
  /** ...and where it ends in the original string (exclusive). */
  ends: number[];
}

/**
 * Search form of a text, with a map back to the original offsets so matches can be drawn on the real text:
 * - Arabic: diacritics and tatweel are ignored; alef forms (أ إ آ ٱ) are one letter; ى and ی are ي; Arabic-Indic digits are digits.
 * - Latin: case and accents are ignored. Any run of whitespace compares equal to a single space.
 */
export function foldWithMap(original: string): Folded {
  const starts: number[] = [];
  const ends: number[] = [];
  let text = '';
  let index = 0;
  for (const ch of original) {
    const folded = foldChar(ch);
    const start = index;
    index += ch.length;
    for (const part of folded) {
      if (part === ' ' && text.endsWith(' ')) {
        // collapse whitespace runs: extend the previous space over this character
        ends[ends.length - 1] = index;
        continue;
      }
      text += part;
      starts.push(start);
      ends.push(index);
    }
  }
  return { text, starts, ends };
}

/** Search form of a query (also trimmed). */
export function normalizeQuery(query: string): string {
  return foldWithMap(query).text.trim();
}

export interface SearchMatch {
  blockId: string;
  /** UTF-16 offsets into the block's plain text (the same coordinates annotations use). */
  start: number;
  end: number;
  /** Order of the block in the article, for sorting and "n of m". */
  blockIndex: number;
}

export interface SearchResult {
  query: string;
  matches: SearchMatch[];
  /** Number of matches. */
  total: number;
  /** Matches found in distinct blocks (a block with three hits counts once). */
  blocks: number;
}

export const MIN_QUERY_LENGTH = 2;

/**
 * Finds every occurrence of `query` in the article text (paragraphs and headings in reading order).
 * Matches never cross a block boundary and do not overlap. A query shorter than two characters finds nothing.
 */
export function searchArticle(article: ArticleDocument, query: string): SearchResult {
  const needle = normalizeQuery(query);
  const empty: SearchResult = { query: needle, matches: [], total: 0, blocks: 0 };
  if (Array.from(needle).length < MIN_QUERY_LENGTH) return empty;

  const matches: SearchMatch[] = [];
  listTextBlocks(article).forEach((block, blockIndex) => {
    const folded = foldWithMap(block.text);
    let from = 0;
    for (
      let at = folded.text.indexOf(needle, from);
      at !== -1;
      at = folded.text.indexOf(needle, from)
    ) {
      const last = at + needle.length - 1;
      const start = folded.starts[at];
      const end = folded.ends[last];
      if (start === undefined || end === undefined) break;
      matches.push({ blockId: block.id, start, end, blockIndex });
      from = at + needle.length;
    }
  });
  return {
    query: needle,
    matches,
    total: matches.length,
    blocks: new Set(matches.map((m) => m.blockId)).size,
  };
}

/** A short piece of the block around a match, for the results list. */
export function snippetFor(
  blockText: string,
  match: Pick<SearchMatch, 'start' | 'end'>,
  radius = 36,
): {
  before: string;
  hit: string;
  after: string;
} {
  const from = Math.max(0, match.start - radius);
  const to = Math.min(blockText.length, match.end + radius);
  return {
    before: `${from > 0 ? '…' : ''}${blockText.slice(from, match.start)}`,
    hit: blockText.slice(match.start, match.end),
    after: `${blockText.slice(match.end, to)}${to < blockText.length ? '…' : ''}`,
  };
}

/** One row of the results list: the match and the text around it. */
export interface SearchHit {
  /** Position of the match in `SearchResult.matches` (the sheet reports it back when the row is chosen). */
  index: number;
  blockId: string;
  before: string;
  hit: string;
  after: string;
}

/** The first `limit` matches as list rows, with a short piece of the paragraph around each. */
export function hitsFor(
  article: ArticleDocument,
  matches: readonly SearchMatch[],
  limit = 30,
): SearchHit[] {
  const text = new Map(listTextBlocks(article).map((b) => [b.id, b.text]));
  return matches.slice(0, limit).map((match, index) => ({
    index,
    blockId: match.blockId,
    ...snippetFor(text.get(match.blockId) ?? '', match),
  }));
}
