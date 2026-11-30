import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  CONTRAST_PAIRS,
  READING_FONT_SIZE,
  THEME_NAMES,
  buildTokensCss,
  clampFontSize,
  colors,
  contrastRatio,
  cssName,
  readingCssVars,
  resolveTheme,
} from './index.ts';

describe('colour tokens', () => {
  it('defines identical token names in every theme', () => {
    const names = Object.keys(colors.light).sort();
    for (const theme of THEME_NAMES) expect(Object.keys(colors[theme]).sort()).toEqual(names);
  });

  it.each(THEME_NAMES)('%s meets WCAG AA for all text pairs', (theme) => {
    for (const [fg, bg] of CONTRAST_PAIRS) {
      const ratio = contrastRatio(colors[theme][fg], colors[theme][bg]);
      expect(ratio, `${theme}: ${fg} on ${bg} = ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('matches the contrast figures printed on the design board (light)', () => {
    expect(contrastRatio(colors.light.ink, colors.light.bg)).toBeCloseTo(14.8, 0);
    expect(contrastRatio(colors.light.onpri, colors.light.pri)).toBeGreaterThan(4.5);
  });
});

describe('generated css', () => {
  it('is in sync with src/tokens.css', () => {
    const onDisk = readFileSync(resolve(import.meta.dirname, 'tokens.css'), 'utf8').replace(
      /\r\n/g,
      '\n',
    );
    expect(onDisk).toBe(buildTokensCss());
  });

  it('exposes every colour token for every theme', () => {
    const css = buildTokensCss();
    for (const key of Object.keys(colors.light)) {
      expect(css).toContain(`--ag-${cssName(key)}:`);
    }
    expect(css).toContain(":root[data-theme='dark']");
    expect(css).toContain(":root[data-theme='sepia']");
    expect(css).toContain(":root[lang='ar']");
  });
});

describe('reading settings', () => {
  it('clamps font size to 15–26', () => {
    expect(clampFontSize(10)).toBe(READING_FONT_SIZE.min);
    expect(clampFontSize(40)).toBe(READING_FONT_SIZE.max);
    expect(clampFontSize(19.4)).toBe(19);
  });

  it('keeps Arabic 1.5px smaller with a taller line height', () => {
    const en = readingCssVars({ theme: 'light', fontSize: 19, lineSpacing: 'normal' }, 'en');
    const ar = readingCssVars({ theme: 'light', fontSize: 19, lineSpacing: 'normal' }, 'ar');
    expect(en['--ag-reading-size']).toBe('19px');
    expect(ar['--ag-reading-size']).toBe('17.5px');
    expect(Number(ar['--ag-reading-lh'])).toBeGreaterThan(Number(en['--ag-reading-lh']));
  });

  it('scales line height with the spacing choice', () => {
    const base = { theme: 'light', fontSize: 19 } as const;
    const compact = Number(
      readingCssVars({ ...base, lineSpacing: 'compact' }, 'en')['--ag-reading-lh'],
    );
    const relaxed = Number(
      readingCssVars({ ...base, lineSpacing: 'relaxed' }, 'en')['--ag-reading-lh'],
    );
    expect(relaxed).toBeGreaterThan(compact);
  });

  it('resolves the system theme from the OS preference and leaves sepia explicit', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('sepia', true)).toBe('sepia');
  });
});
