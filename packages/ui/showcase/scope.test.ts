import { describe, expect, it } from 'vitest';
import { THEME_NAMES, buildTokensCss, colors } from '@amigurumi/design-tokens';
import { formatRatio, gradeContrast, localeVars, themeVars } from './scope.ts';

/** Custom properties declared in the first rule whose selector contains `selector`. */
function declarations(css: string, selector: string): Record<string, string> {
  const start = css.indexOf(selector);
  expect(start, `selector ${selector}`).toBeGreaterThanOrEqual(0);
  const body = css.slice(css.indexOf('{', start) + 1, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const line of body.split(';')) {
    const match = /^\s*(--[\w-]+)\s*:\s*(.+?)\s*$/s.exec(line);
    if (match?.[1] && match[2]) out[match[1]] = match[2];
  }
  return out;
}

describe('themeVars', () => {
  const css = buildTokensCss();
  const selectors = {
    light: ":root[data-theme='light']",
    dark: ":root[data-theme='dark']",
    sepia: ":root[data-theme='sepia']",
  } as const;

  it.each(THEME_NAMES)('%s colours match the generated stylesheet', (theme) => {
    const generated = declarations(css, selectors[theme]);
    const vars = themeVars(theme);
    for (const [name, value] of Object.entries(generated)) {
      if (name.startsWith('--ag-space') || name.startsWith('--ag-radius')) continue;
      if (name in vars) expect(vars[name], name).toBe(value);
    }
    for (const key of Object.keys(colors[theme])) {
      const name = `--ag-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
      expect(vars[name], name).toBeDefined();
      expect(generated[name], name).toBe(vars[name]);
    }
  });

  it('uses the darker shadows only in dark and sets the colour scheme', () => {
    expect(declarations(css, selectors.dark)['--ag-e2']).toBe(themeVars('dark')['--ag-e2']);
    expect(themeVars('light')['--ag-e2']).toBe(themeVars('sepia')['--ag-e2']);
    expect(themeVars('dark')['color-scheme']).toBe('dark');
    expect(themeVars('sepia')['color-scheme']).toBe('light');
  });
});

describe('localeVars', () => {
  const css = buildTokensCss();

  it('matches the generated Arabic stylesheet block', () => {
    const generated = declarations(css, ":root[lang='ar']");
    const vars = localeVars('ar');
    expect(Object.keys(vars).sort()).toEqual(Object.keys(generated).sort());
    for (const [name, value] of Object.entries(generated)) expect(vars[name], name).toBe(value);
  });

  it('matches the generated English block (the default)', () => {
    const generated = declarations(css, ":root[lang='en']");
    const vars = localeVars('en');
    for (const [name, value] of Object.entries(generated)) expect(vars[name], name).toBe(value);
  });
});

describe('gradeContrast', () => {
  it('grades ratios the WCAG way', () => {
    expect(gradeContrast('#000000', '#FFFFFF').level).toBe('AAA');
    expect(gradeContrast('#767676', '#FFFFFF').level).toBe('AA');
    expect(gradeContrast('#949494', '#FFFFFF').level).toBe('AA-large');
    expect(gradeContrast('#CCCCCC', '#FFFFFF')).toMatchObject({ level: 'fail', passesAA: false });
  });

  it('matches the board targets for the light theme', () => {
    const light = colors.light;
    expect(gradeContrast(light.ink, light.bg).ratio).toBeGreaterThan(14);
    expect(gradeContrast(light.pri, light.bg).passesAA).toBe(true);
  });

  it('truncates rather than rounds up so a near miss never reads as a pass', () => {
    expect(formatRatio(4.499)).toBe('4.49:1');
    expect(formatRatio(14.8)).toBe('14.80:1');
  });
});
