/**
 * Design tokens, extracted from the design canvas (boards S01b colour, S01c type, S01d layout, S08a hand-off).
 * Values marked `derived` were not printed on the boards (dark/sepia line2, on-primary and the dark highlight tints)
 * and were chosen to keep the board's contrast targets. Confirm against the canvas when the client signs off.
 */

export const THEME_NAMES = ['light', 'dark', 'sepia'] as const;
export type ThemeName = (typeof THEME_NAMES)[number];

export interface ColorTokens {
  bg: string;
  surf: string;
  sunk: string;
  ink: string;
  ink2: string;
  mut: string;
  line: string;
  line2: string;
  pri: string;
  priD: string;
  onpri: string;
  soft: string;
  sage: string;
  sageT: string;
  apr: string;
  aprT: string;
  success: string;
  warning: string;
  error: string;
  info: string;
  /** Highlighter / sticky-note colours. Ink must read on every one. */
  hlYellow: string;
  hlPink: string;
  hlGreen: string;
  hlBlue: string;
  hlLilac: string;
}

const semantic = { success: '#3F7D58', warning: '#B7791F', error: '#C0392B', info: '#4F7396' };

export const colors: Record<ThemeName, ColorTokens> = {
  light: {
    bg: '#FBF6F0',
    surf: '#FFFFFF',
    sunk: '#F4EAE1',
    ink: '#2B1F1E',
    ink2: '#5E4A47',
    mut: '#76615B',
    line: '#EADFD6',
    line2: '#D8C9BE',
    pri: '#D81B60',
    priD: '#AD1457',
    onpri: '#FFFFFF',
    soft: '#FDE4EA',
    sage: '#E3EDE5',
    sageT: '#3F6350',
    apr: '#FCE8D8',
    aprT: '#9A4F1C',
    ...semantic,
    hlYellow: '#FBE38E',
    hlPink: '#F8B9C8',
    hlGreen: '#B8DBC1',
    hlBlue: '#B9D3EE',
    hlLilac: '#D9C8F0',
  },
  dark: {
    bg: '#1B1415',
    surf: '#251C1E',
    sunk: '#150F10',
    ink: '#F6ECE7',
    ink2: '#D2C1BA',
    mut: '#A8978F',
    line: '#3B2D30',
    line2: '#4D3C40' /* derived */,
    pri: '#F06292',
    priD: '#F48FB1',
    onpri: '#2B0A14' /* derived */,
    soft: '#3A222B',
    sage: '#24342B',
    sageT: '#9CC9AE' /* derived */,
    apr: '#3B2B20',
    aprT: '#F2B98C' /* derived */,
    // brighter status colours so they pass on the dark surface (derived)
    success: '#6DBE8B',
    warning: '#E0A84C',
    error: '#EE7B6E',
    info: '#7FA6CC',
    // deep tints in dark (derived)
    hlYellow: '#5C4B12',
    hlPink: '#6B2F42',
    hlGreen: '#2F5A3E',
    hlBlue: '#2E4A6B',
    hlLilac: '#4B3A6B',
  },
  sepia: {
    bg: '#F3E7D0',
    surf: '#FAF1DE',
    sunk: '#EADBBE',
    ink: '#43331F',
    ink2: '#6B5638',
    mut: '#6F5B3E',
    line: '#DCCBA8',
    line2: '#CBB88F' /* derived */,
    pri: '#B5294F',
    priD: '#8F1F3E',
    onpri: '#FFFFFF',
    soft: '#F3D9CF',
    sage: '#DDE3C8',
    sageT: '#4A5A32' /* derived */,
    apr: '#F0DCBB',
    aprT: '#7A4A1C' /* derived */,
    ...semantic,
    hlYellow: '#F0D77A' /* derived */,
    hlPink: '#EDB1BF' /* derived */,
    hlGreen: '#B3D3AE' /* derived */,
    hlBlue: '#B1C9E0' /* derived */,
    hlLilac: '#D3C0E6' /* derived */,
  },
};

/** Pairs that must meet WCAG AA (4.5:1) in every theme. Checked by tests. */
export const CONTRAST_PAIRS: readonly [fg: keyof ColorTokens, bg: keyof ColorTokens][] = [
  ['ink', 'bg'],
  ['ink', 'surf'],
  ['ink2', 'bg'],
  ['mut', 'bg'],
  ['onpri', 'pri'],
  ['pri', 'bg'],
  ['sageT', 'sage'],
  ['aprT', 'apr'],
  ['ink', 'hlYellow'],
  ['ink', 'hlPink'],
  ['ink', 'hlGreen'],
  ['ink', 'hlBlue'],
  ['ink', 'hlLilac'],
];

// ── Typography ────────────────────────────────────────────────────────────

export type LocaleCode = 'ar' | 'en';

export const fontFamilies = {
  en: {
    display: "'Fraunces', 'Georgia', serif",
    ui: "'Manrope', 'Segoe UI', system-ui, sans-serif",
    reading: "'Newsreader', 'Georgia', serif",
  },
  ar: {
    display: "'Alexandria', 'Noto Sans Arabic', 'Segoe UI', sans-serif",
    ui: "'Alexandria', 'Noto Sans Arabic', 'Segoe UI', sans-serif",
    reading: "'Noto Sans Arabic', 'Alexandria', 'Segoe UI', sans-serif",
  },
} as const;

/** Google Fonts stylesheet covering every family above. */
export const GOOGLE_FONTS_HREF =
  'https://fonts.googleapis.com/css2?family=Alexandria:wght@300..800&family=Fraunces:opsz,wght@9..144,500..700&family=Manrope:wght@400..800&family=Newsreader:ital,opsz,wght@0,6..72,400..600;1,6..72,400&family=Noto+Sans+Arabic:wght@400..700&display=swap';

export interface TypeStep {
  /** px */
  size: number;
  weight: number;
  /** unitless line height */
  lineHeight: number;
  /** em, English display only */
  letterSpacing?: number;
}

export type TypeStepName = 'display' | 'h1' | 'h2' | 'title' | 'body' | 'caption';

export const typeScale: Record<LocaleCode, Record<TypeStepName, TypeStep>> = {
  en: {
    display: { size: 40, weight: 600, lineHeight: 1.1, letterSpacing: -0.02 },
    h1: { size: 30, weight: 600, lineHeight: 1.2, letterSpacing: -0.01 },
    h2: { size: 22, weight: 600, lineHeight: 1.3 },
    title: { size: 17, weight: 700, lineHeight: 1.35 },
    body: { size: 15, weight: 500, lineHeight: 1.5 },
    caption: { size: 12.5, weight: 500, lineHeight: 1.4 },
  },
  ar: {
    display: { size: 34, weight: 600, lineHeight: 1.35 },
    h1: { size: 26, weight: 600, lineHeight: 1.45 },
    h2: { size: 20, weight: 600, lineHeight: 1.5 },
    title: { size: 17, weight: 700, lineHeight: 1.5 },
    body: { size: 15, weight: 500, lineHeight: 1.7 },
    caption: { size: 12.5, weight: 500, lineHeight: 1.6 },
  },
};

/** Reading body. Arabic is 1.5px smaller at the same step and gets a taller line. */
export const readingScale = {
  en: { size: 19, weight: 400, lineHeight: 1.65 },
  ar: { size: 17.5, weight: 400, lineHeight: 1.95 },
} as const;

export const READING_FONT_SIZE = { min: 15, max: 26, default: 19 } as const;

/** Multiplier applied on top of the locale's base reading line height. */
export const LINE_SPACING_FACTOR = { compact: 0.92, normal: 1, relaxed: 1.12 } as const;

// ── Layout ────────────────────────────────────────────────────────────────

export const space = { 1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 8: 32, 10: 40, 12: 48 } as const;
export const radii = { sm: 8, md: 12, lg: 16, xl: 24, pill: 9999 } as const;

export const elevation = {
  e0: 'none',
  e1: '0 1px 3px rgba(43, 31, 30, 0.12)',
  e2: '0 6px 18px rgba(43, 31, 30, 0.14)',
  e3: '0 18px 44px rgba(43, 31, 30, 0.22)',
} as const;

export const breakpoints = {
  /** phone 360–430 */
  phone: 360,
  /** large phone / small tablet: reader column max 640 */
  large: 600,
  tablet: 768,
  /** dashboard laptop: 12 col, 248px sidebar */
  dashboard: 1180,
} as const;

export const iconSizes = { inline: 16, nav: 20, default: 22, large: 28 } as const;
export const ICON_STROKE = 1.75;

export const layout = {
  touchTarget: 48,
  touchSpacing: 8,
  pageMargin: 20,
  gutter: 12,
  readerColumn: 640,
  readerProgress: 3,
  bottomNav: 72,
  miniPlayer: 64,
  sidebar: 248,
  safeArea: { status: 24, gestureMin: 16, gestureMax: 34 },
} as const;

export const motion = { fast: 120, base: 200, slow: 320 } as const;
