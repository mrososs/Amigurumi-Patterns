import {
  READING_FONT_SIZE,
  colors,
  cssName,
  fontFamilies,
  readingCssVars,
  readingScale,
  typeScale,
  type LineSpacing,
  type LocaleCode,
  type ThemeName,
} from '@amigurumi/design-tokens';

export interface PreviewSettings {
  theme: ThemeName;
  locale: LocaleCode;
  fontSize: number;
  lineSpacing: LineSpacing;
}

export const DEFAULT_PREVIEW_SETTINGS: Omit<PreviewSettings, 'locale'> = {
  theme: 'light',
  fontSize: READING_FONT_SIZE.default,
  lineSpacing: 'normal',
};

/**
 * The reader's tokens, scoped to one element instead of `<html>`: colours of the chosen theme, the locale's
 * type families and steps, and the reading size / line height from `readingCssVars` (the function the mobile
 * reader uses). Everything not set here (spacing, radii, elevation) inherits from `:root`.
 */
export function previewCssVars(settings: PreviewSettings): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(colors[settings.theme])) {
    vars[`--ag-${cssName(key)}`] = String(value);
  }
  const fonts = fontFamilies[settings.locale];
  vars['--ag-font-display'] = fonts.display;
  vars['--ag-font-ui'] = fonts.ui;
  vars['--ag-font-reading'] = fonts.reading;
  for (const [step, t] of Object.entries(typeScale[settings.locale])) {
    vars[`--ag-${step}-size`] = `${t.size}px`;
    vars[`--ag-${step}-weight`] = String(t.weight);
    vars[`--ag-${step}-lh`] = String(t.lineHeight);
  }
  vars['--ag-reading-weight'] = String(readingScale[settings.locale].weight);
  Object.assign(
    vars,
    readingCssVars(
      { theme: settings.theme, fontSize: settings.fontSize, lineSpacing: settings.lineSpacing },
      settings.locale,
    ),
  );
  vars['color-scheme'] = settings.theme === 'dark' ? 'dark' : 'light';
  return vars;
}

export interface DeviceSize {
  id: string;
  width: number;
  height: number;
}

/** Device frames of the preview page (screen 05). */
export const DEVICES: readonly DeviceSize[] = [
  { id: '360x800', width: 360, height: 800 },
  { id: '390x844', width: 390, height: 844 },
  { id: '412x915', width: 412, height: 915 },
  { id: '430x932', width: 430, height: 932 },
];

export const DEFAULT_DEVICE: DeviceSize = DEVICES[1] ?? { id: '390x844', width: 390, height: 844 };

/** Typography of the editing surface: the article's language drives font family, size and line height. */
export function editorSurfaceVars(locale: LocaleCode): Record<string, string> {
  const fonts = fontFamilies[locale];
  const scale = readingScale[locale];
  return {
    '--ag-font-display': fonts.display,
    '--ag-font-reading': fonts.reading,
    '--ag-reading-size': `${scale.size}px`,
    '--ag-reading-lh': String(scale.lineHeight),
  };
}
