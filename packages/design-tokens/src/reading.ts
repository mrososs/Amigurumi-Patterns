import {
  LINE_SPACING_FACTOR,
  READING_FONT_SIZE,
  readingScale,
  type LocaleCode,
  type ThemeName,
} from './tokens.ts';

export type LineSpacing = keyof typeof LINE_SPACING_FACTOR;
export type ThemeChoice = ThemeName | 'system';

export interface ReadingSettings {
  theme: ThemeChoice;
  fontSize: number;
  lineSpacing: LineSpacing;
}

export const DEFAULT_READING_SETTINGS: ReadingSettings = {
  theme: 'system',
  fontSize: READING_FONT_SIZE.default,
  lineSpacing: 'normal',
};

export function clampFontSize(size: number): number {
  return Math.min(READING_FONT_SIZE.max, Math.max(READING_FONT_SIZE.min, Math.round(size)));
}

/** `system` resolves to dark or light from the OS preference; sepia is always explicit. */
export function resolveTheme(choice: ThemeChoice, prefersDark: boolean): ThemeName {
  if (choice === 'system') return prefersDark ? 'dark' : 'light';
  return choice;
}

/**
 * CSS custom properties for the reader column. The slider value is the English size;
 * Arabic text is 1.5px smaller at every step (design rule) and keeps its taller base line height.
 */
export function readingCssVars(
  settings: ReadingSettings,
  locale: LocaleCode,
): Record<'--ag-reading-size' | '--ag-reading-lh', string> {
  const base = readingScale[locale];
  const delta = readingScale.en.size - readingScale.ar.size;
  const size = clampFontSize(settings.fontSize) - (locale === 'ar' ? delta : 0);
  const lineHeight = base.lineHeight * LINE_SPACING_FACTOR[settings.lineSpacing];
  return {
    '--ag-reading-size': `${size}px`,
    '--ag-reading-lh': String(Math.round(lineHeight * 1000) / 1000),
  };
}
