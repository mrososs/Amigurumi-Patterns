/**
 * Crochet shorthand recognised by the "mark crochet terms" helper. The list is deliberately short and conservative:
 * the helper must never turn an ordinary sentence into a pile of stitch marks.
 *
 * English abbreviations (`sc`, `inc`, `sl st`, `R3` …) are unambiguous. Arabic pattern text writes the same terms as
 * ordinary words, and several of them are also everyday words (`حشو` is both "single crochet" and "stuffing"), so an
 * Arabic term is only marked in two situations that cannot occur in prose:
 *
 *  1. directly after a count: `6 حشو`, `٦ تزايد`;
 *  2. inside a short bracket group that contains nothing but terms, counts and commas: `( حشو ، تزايد )`.
 *
 * Only the single word is marked (never the number next to it, never a multi-word phrase), because the stitch mark is
 * an LTR isolate and a multi-word Arabic phrase inside it would be shown in the wrong order.
 */

/** Arabic crochet terms as they appear in the pattern text of the design (see docs/design). One word each. */
export const ARABIC_STITCH_TERMS: readonly string[] = [
  'حشو', // sc: single crochet (also "stuffing": only marked in the two contexts above)
  'تزايد', // inc: increase
  'تناقص', // dec: decrease
  'منزلقة', // sl st: slip stitch (غرزة منزلقة)
  'سلسلة', // ch: chain, singular
  'سلاسل', // ch: chains
];

/**
 * Arabic terms that look like crochet words but are NOT marked. Documented so nobody adds them by mistake:
 * `دائرة سحرية` (magic ring, two words), `زيادة` / `نقصان` (ordinary words for increase / decrease), `غرزة` (stitch,
 * far too common), `صف` / `الصف` (row: a label, not a stitch).
 */
export const ARABIC_TERMS_NOT_MARKED: readonly string[] = [
  'دائرة سحرية',
  'زيادة',
  'نقصان',
  'غرزة',
  'صف',
  'الصف',
];

/** Digits: Western, Arabic-Indic (U+0660..0669) and Extended Arabic-Indic (U+06F0..06F9), as written by authors. */
export const COUNT_DIGITS = '0-9\\u0660-\\u0669\\u06F0-\\u06F9';

/** Separators allowed between the items of a bracket group: spaces, Latin and Arabic commas and semicolons, `*`. */
export const GROUP_SEPARATORS = '\\s,\\u060C;\\u061B*';

/** Longest bracket group looked at, in characters: crochet repeats are short, prose in brackets is not. */
export const MAX_GROUP_LENGTH = 80;
