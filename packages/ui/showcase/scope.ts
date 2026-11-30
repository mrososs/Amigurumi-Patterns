import {
  colors,
  contrastRatio,
  cssName,
  elevation,
  fontFamilies,
  readingScale,
  typeScale,
  type ColorTokens,
  type LocaleCode,
  type ThemeName,
} from '@amigurumi/design-tokens';

/**
 * tokens.css switches themes on `:root[data-theme]`, so a second theme cannot be shown on the same page through CSS.
 * These helpers produce the same custom properties as inline style, which scopes a theme or a locale to one element.
 * `scope.test.ts` asserts they stay identical to the generated stylesheet.
 */

/** Dark elevation is darker; the other themes use the light values (see css.ts). */
const DARK_ELEVATION = {
  e1: '0 1px 3px rgba(0, 0, 0, 0.5)',
  e2: '0 6px 18px rgba(0, 0, 0, 0.5)',
  e3: '0 18px 44px rgba(0, 0, 0, 0.6)',
} as const;

export function themeVars(theme: ThemeName): Record<string, string> {
  const vars: Record<string, string> = {};
  const tokens: Record<string, string> = { ...colors[theme] };
  for (const [key, value] of Object.entries(tokens)) vars[`--ag-${cssName(key)}`] = value;
  const shadows = theme === 'dark' ? DARK_ELEVATION : elevation;
  vars['--ag-e1'] = shadows.e1;
  vars['--ag-e2'] = shadows.e2;
  vars['--ag-e3'] = shadows.e3;
  vars['color-scheme'] = theme === 'dark' ? 'dark' : 'light';
  return vars;
}

export function localeVars(locale: LocaleCode): Record<string, string> {
  const family = fontFamilies[locale];
  const vars: Record<string, string> = {
    '--ag-font-display': family.display,
    '--ag-font-ui': family.ui,
    '--ag-font-reading': family.reading,
  };
  for (const [step, t] of Object.entries(typeScale[locale])) {
    vars[`--ag-${step}-size`] = `${t.size}px`;
    vars[`--ag-${step}-weight`] = String(t.weight);
    vars[`--ag-${step}-lh`] = String(t.lineHeight);
    if (t.letterSpacing !== undefined) vars[`--ag-${step}-ls`] = `${t.letterSpacing}em`;
  }
  const reading = readingScale[locale];
  vars['--ag-reading-size'] = `${reading.size}px`;
  vars['--ag-reading-lh'] = String(reading.lineHeight);
  vars['--ag-reading-weight'] = String(reading.weight);
  return vars;
}

export type TokenName = keyof ColorTokens;

export interface ContrastGrade {
  ratio: number;
  /** `AAA` 7:1, `AA` 4.5:1, `AA-large` 3:1 (large text and UI parts only), otherwise `fail`. */
  level: 'AAA' | 'AA' | 'AA-large' | 'fail';
  passesAA: boolean;
}

export function gradeContrast(foreground: string, background: string): ContrastGrade {
  const ratio = contrastRatio(foreground, background);
  const level = ratio >= 7 ? 'AAA' : ratio >= 4.5 ? 'AA' : ratio >= 3 ? 'AA-large' : 'fail';
  return { ratio, level, passesAA: ratio >= 4.5 };
}

export function formatRatio(ratio: number): string {
  return `${(Math.floor(ratio * 100) / 100).toFixed(2)}:1`;
}
