import {
  ARABIC_STITCH_TERMS,
  COUNT_DIGITS,
  GROUP_SEPARATORS,
  MAX_GROUP_LENGTH,
} from './stitchTerms.ts';

export interface TextRange {
  from: number;
  to: number;
}

const DIGIT = `[${COUNT_DIGITS}]`;
const NOT_WORD = '(?<![\\p{L}\\p{M}\\p{N}_])';
const NOT_WORD_AFTER = '(?![\\p{L}\\p{M}\\p{N}_])';
const ABBREVIATIONS = `sl\\s?st|sc|dc|hdc|tr|dtr|inc|dec|ch|sts?|MR|BLO|FLO|rep|sk|yo|rnds?|R${DIGIT}+`;

/**
 * Crochet shorthand: a count in brackets `(12)` / `(١٢)`, a repeat `*6`, or an abbreviation (`sc`, `inc`,
 * `sl st`, `R3`), optionally led by its own number (`6 sc`).
 */
const SHORTHAND = new RegExp(
  [
    `\\(\\s*${DIGIT}+\\s*\\)`,
    `\\*\\s*${DIGIT}+`,
    `${NOT_WORD}(?:${DIGIT}+\\s)?(?:${ABBREVIATIONS})${NOT_WORD_AFTER}`,
  ].join('|'),
  'gu',
);

const TERM = ARABIC_STITCH_TERMS.join('|');

/** An Arabic term right after a count: `6 حشو`, `٦ تزايد`. Group 1 is the term (the count is not marked). */
const TERM_AFTER_COUNT = new RegExp(
  `${NOT_WORD}${DIGIT}+[ \\u00A0](${TERM})${NOT_WORD_AFTER}`,
  'gdu',
);

const GROUP = new RegExp(`\\(([^()\\n]{1,${String(MAX_GROUP_LENGTH)}})\\)`, 'gdu');
const GROUP_TOKEN = new RegExp(`^(?:${TERM}|${DIGIT}+)$`, 'u');
const SEPARATOR = new RegExp(`[${GROUP_SEPARATORS}]+`, 'u');
const TERM_IN_GROUP = new RegExp(`${NOT_WORD}(?:${TERM})${NOT_WORD_AFTER}`, 'gu');

/** Arabic terms in a bracket group that holds nothing but terms, counts and separators: `( حشو ، تزايد )`. */
function termsInGroups(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  for (const match of text.matchAll(GROUP)) {
    const inner = match[1];
    const span = match.indices?.[1];
    if (inner === undefined || !span) continue;
    const tokens = inner.split(SEPARATOR).filter((token) => token !== '');
    const onlyShorthand = tokens.every((token) => GROUP_TOKEN.test(token));
    const hasTerm = tokens.some((token) => !new RegExp(`^${DIGIT}+$`, 'u').test(token));
    if (!onlyShorthand || !hasTerm) continue;
    for (const term of inner.matchAll(TERM_IN_GROUP)) {
      const from = span[0] + term.index;
      ranges.push({ from, to: from + term[0].length });
    }
  }
  return ranges;
}

function termsAfterCounts(text: string): TextRange[] {
  const ranges: TextRange[] = [];
  for (const match of text.matchAll(TERM_AFTER_COUNT)) {
    const span = match.indices?.[1];
    if (span) ranges.push({ from: span[0], to: span[1] });
  }
  return ranges;
}

/**
 * Ranges (offsets into `text`) that look like crochet abbreviations, stitch counts, or Arabic crochet terms in the
 * two safe contexts described in `stitchTerms.ts`. Sorted, without overlaps.
 */
export function findStitchRanges(text: string): TextRange[] {
  const found: TextRange[] = [];
  for (const match of text.matchAll(SHORTHAND)) {
    found.push({ from: match.index, to: match.index + match[0].length });
  }
  found.push(...termsAfterCounts(text), ...termsInGroups(text));
  found.sort((a, b) => a.from - b.from || b.to - a.to);

  const merged: TextRange[] = [];
  for (const range of found) {
    const last = merged[merged.length - 1];
    if (last && range.from < last.to) continue;
    merged.push(range);
  }
  return merged;
}
