import { text, type InlineNode } from '@amigurumi/article-schema';

export type Lang = 'ar' | 'en';
export interface Bi {
  ar: string;
  en: string;
}
export const bi = (ar: string, en: string): Bi => ({ ar, en });

// ── Inline text ───────────────────────────────────────────────────────────

/** Crochet abbreviations and counts such as `(12)` get the `stitch` mark so the renderer keeps them LTR. */
const STITCH_TOKEN = /(\(\d+\)|\b(?:sc|inc|dec|hdc|dc|ch|sl st|MR|blo|sts?)\b)/u;
const BOLD_TOKEN = /(\*\*[^*]+\*\*)/u;

function stitchNodes(value: string): InlineNode[] {
  // With a capture group, `split` puts every match at an odd index.
  return value
    .split(STITCH_TOKEN)
    .flatMap((piece, i) =>
      piece === '' ? [] : [i % 2 === 1 ? text(piece, ['stitch']) : text(piece)],
    );
}

/** `rich('R2: inc in every stitch (12)')` → text nodes with `stitch` marks. `**bold**` is supported too. */
export function rich(value: string): InlineNode[] {
  return value
    .split(BOLD_TOKEN)
    .flatMap((piece, i) =>
      piece === '' ? [] : i % 2 === 1 ? [text(piece.slice(2, -2), ['bold'])] : stitchNodes(piece),
    );
}

// ── Arabic number agreement ───────────────────────────────────────────────

/** "stitch" with the number agreeing in Arabic: 1 غرزة, 2 غرزتان, 3-10 غرز, 11+ غرزة. */
export function arStitches(n: number): string {
  if (n === 1) return 'غرزة';
  if (n === 2) return 'غرزتان';
  return n <= 10 ? `${n} غرز` : `${n} غرزة`;
}

function arSc(n: number): string {
  if (n === 1) return 'غرزة مفردة';
  if (n === 2) return 'غرزتان مفردتان';
  return n <= 10 ? `${n} غرز مفردة` : `${n} غرزة مفردة`;
}

// ── Round generation ──────────────────────────────────────────────────────

export interface Round {
  /** 1-based round number within the piece. */
  n: number;
  /** Stitch count at the end of the round. */
  count: number;
  text: Bi;
}

export function roundLabel(lang: Lang, n: number): string {
  return lang === 'ar' ? `الدورة ${n}` : `R${n}`;
}

export interface SphereOptions {
  /** Maximum stitch count, a multiple of 6. */
  max: number;
  /** Rounds worked evenly at `max`. */
  even: number;
  /** Decrease back down to 6 (closed shapes). Otherwise the piece stays open. */
  decrease?: boolean;
  /** Add a back-loop-only round after the increases (baskets). */
  backLoop?: boolean;
}

/** Rounds of a spiral piece worked from a magic ring, with the usual 6-stitch increase pattern. */
export function spiralRounds(opts: SphereOptions): Round[] {
  const steps = Math.max(1, Math.round(opts.max / 6));
  const rounds: Round[] = [];
  const push = (count: number, en: string, ar: string): void => {
    rounds.push({ n: rounds.length + 1, count, text: { en, ar } });
  };

  push(6, '6 sc in a magic ring (6)', '6 غرز مفردة في حلقة سحرية (6)');
  for (let j = 2; j <= steps; j += 1) {
    const count = 6 * j;
    if (j === 2) {
      push(count, `inc in every stitch (${count})`, `زيادة في كل غرزة (${count})`);
    } else {
      const k = j - 2;
      push(count, `(${k} sc, inc) × 6 (${count})`, `(${arSc(k)}، زيادة) × 6 (${count})`);
    }
  }
  if (opts.backLoop) {
    push(
      steps * 6,
      `sc in back loops only (blo) (${steps * 6})`,
      `غرزة مفردة في الحلقة الخلفية فقط (${steps * 6})`,
    );
  }
  for (let e = 0; e < opts.even; e += 1) {
    push(
      steps * 6,
      `sc in each stitch around (${steps * 6})`,
      `غرزة مفردة في كل غرزة (${steps * 6})`,
    );
  }
  if (opts.decrease) {
    for (let j = steps - 1; j >= 1; j -= 1) {
      const count = 6 * j;
      if (j === 1) {
        push(count, `dec 6 times (${count})`, `إنقاص 6 مرات (${count})`);
      } else {
        const k = j - 1;
        push(count, `(${k} sc, dec) × 6 (${count})`, `(${arSc(k)}، إنقاص) × 6 (${count})`);
      }
    }
  }
  return rounds;
}

/** Plain-text row, e.g. `R3: (1 sc, inc) × 6 (18)`. */
export function roundText(lang: Lang, round: Round): string {
  return `${roundLabel(lang, round.n)}: ${round.text[lang]}`;
}

export function checkpoint(lang: Lang, count: number): string {
  return lang === 'ar'
    ? `للتأكد: يجب أن يكون في آخر دورة ${arStitches(count)}.`
    : `Check: you should have ${count} stitches in the last round.`;
}
