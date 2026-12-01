import {
  fontFamilies,
  readingCssVars,
  typeScale,
  type LocaleCode,
  type ReadingSettings,
} from '@amigurumi/design-tokens';

export type ReaderCssVars = Record<
  | '--ag-reading-size'
  | '--ag-reading-lh'
  | '--ag-font-display'
  | '--ag-font-ui'
  | '--ag-font-reading'
  | '--ag-h1-size'
  | '--ag-h1-lh'
  | '--ag-h1-ls',
  string
>;

/**
 * Inline CSS variables for the reader column.
 * - Size and line height come from the shared `readingCssVars` (Arabic is 1.5px smaller at every step).
 * - Fonts and the title size follow the PATTERN's language, not the app language: an English pattern read in the
 *   Arabic UI must still use the English reading face (and the reverse), because `:root[lang]` only reflects the UI.
 */
export function readerCssVars(settings: ReadingSettings, patternLocale: LocaleCode): ReaderCssVars {
  const fonts = fontFamilies[patternLocale];
  const h1 = typeScale[patternLocale].h1;
  return {
    ...readingCssVars(settings, patternLocale),
    '--ag-font-display': fonts.display,
    '--ag-font-ui': fonts.ui,
    '--ag-font-reading': fonts.reading,
    '--ag-h1-size': `${h1.size}px`,
    '--ag-h1-lh': String(h1.lineHeight),
    '--ag-h1-ls': `${h1.letterSpacing ?? 0}em`,
  };
}

export function prefersReducedMotion(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** Smooth scrolling unless the reader asked the system for reduced motion. */
export function scrollBehavior(): ScrollBehavior {
  return prefersReducedMotion() ? 'auto' : 'smooth';
}
