import { computed, reactive } from 'vue';
import {
  LINE_SPACING_FACTOR,
  READING_FONT_SIZE,
  THEME_NAMES,
  clampFontSize,
  readingCssVars,
  type LineSpacing,
  type LocaleCode,
  type ThemeName,
} from '@amigurumi/design-tokens';
import { localeDir } from '@amigurumi/localization';

export type DirChoice = 'auto' | 'ltr' | 'rtl';
export const DIR_CHOICES: readonly DirChoice[] = ['auto', 'ltr', 'rtl'];
export const LINE_SPACINGS = Object.keys(LINE_SPACING_FACTOR) as LineSpacing[];

export interface ShowcaseState {
  locale: LocaleCode;
  dirChoice: DirChoice;
  theme: ThemeName;
  fontSize: number;
  lineSpacing: LineSpacing;
  /** Token search, shared by the colour, typography and layout pages. */
  query: string;
}

function isOneOf<T extends string>(value: string | null, list: readonly T[]): value is T {
  return value !== null && (list as readonly string[]).includes(value);
}

/** Deep links for reviewing one configuration: `?lang=ar&dir=ltr&theme=dark&size=22&spacing=relaxed`. */
export function stateFromSearch(search: string): ShowcaseState {
  const params = new URLSearchParams(search);
  const lang = params.get('lang');
  const dir = params.get('dir');
  const theme = params.get('theme');
  const spacing = params.get('spacing');
  const size = Number(params.get('size'));
  return {
    locale: isOneOf(lang, ['ar', 'en'] as const) ? lang : 'en',
    dirChoice: isOneOf(dir, DIR_CHOICES) ? dir : 'auto',
    theme: isOneOf(theme, THEME_NAMES) ? theme : 'light',
    fontSize: Number.isFinite(size) && size > 0 ? clampFontSize(size) : READING_FONT_SIZE.default,
    lineSpacing: isOneOf(spacing, LINE_SPACINGS) ? spacing : 'normal',
    query: '',
  };
}

export const state = reactive<ShowcaseState>(
  stateFromSearch(typeof location === 'undefined' ? '' : location.search),
);

/** Effective writing direction: follows the language unless the switch overrides it. */
export const dir = computed<'ltr' | 'rtl'>(() =>
  state.dirChoice === 'auto' ? localeDir(state.locale) : state.dirChoice,
);

/** `--ag-reading-size` and `--ag-reading-lh` for the active locale, exactly as the reader app computes them. */
export const readingVars = computed(() =>
  readingCssVars(
    { theme: state.theme, fontSize: state.fontSize, lineSpacing: state.lineSpacing },
    state.locale,
  ),
);

/** Mirrors the state onto <html>, where tokens.css expects `lang`, `dir` and `data-theme`. */
export function applyToDocument(doc: Document = document): void {
  const root = doc.documentElement;
  root.lang = state.locale;
  root.dir = dir.value;
  root.dataset['theme'] = state.theme;
}
