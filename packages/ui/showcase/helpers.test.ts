import { describe, expect, it } from 'vitest';
import { LINE_SPACING_FACTOR, READING_FONT_SIZE } from '@amigurumi/design-tokens';
import { ICONS } from './data/icons.ts';
import { ASSET_STATUSES, STATUS_MEANING, STATUS_RULE, STATUS_TONE } from './data/licences.ts';
import { dictionary } from './i18n.ts';
import { PAGES, parseHash } from './router.ts';
import { matchesQuery } from './search.ts';
import { usageSnippet } from './snippet.ts';
import { allAssets } from '../src/index.ts';
import { stateFromSearch } from './state.ts';

describe('matchesQuery', () => {
  it('matches case-insensitively on any field and treats empty as all', () => {
    expect(matchesQuery('', 'x')).toBe(true);
    expect(matchesQuery('  ', 'x')).toBe(true);
    expect(matchesQuery('PRI', 'ag-pri-d', '#AD1457')).toBe(true);
    expect(matchesQuery('ad14', 'ag-pri-d', '#AD1457')).toBe(true);
    expect(matchesQuery('16px', 'space-4', '16px')).toBe(true);
    expect(matchesQuery('zzz', 'ag-pri', 16, undefined)).toBe(false);
  });
});

describe('usageSnippet', () => {
  it('omits defaults and renders booleans, numbers and strings', () => {
    expect(
      usageSnippet(
        'AgButton',
        { variant: 'soft', size: 'md', loading: true, disabled: false },
        { variant: 'primary', size: 'md', loading: false, disabled: false },
        'Save',
      ),
    ).toBe('<AgButton variant="soft" loading>Save</AgButton>');
    expect(usageSnippet('ProgressBar', { value: 0.4, label: 'Progress' })).toBe(
      '<ProgressBar :value="0.4" label="Progress" />',
    );
    expect(usageSnippet('AgSwitch', {})).toBe('<AgSwitch />');
    expect(usageSnippet('AgInput', { multiline: false }, {})).toBe(
      '<AgInput :multiline="false" />',
    );
  });
});

describe('router', () => {
  it('parses pages and anchors and falls back to colour', () => {
    expect(parseHash('#/components/comp-forms')).toEqual({
      page: 'components',
      anchor: 'comp-forms',
    });
    expect(parseHash('#/article')).toEqual({ page: 'article', anchor: '' });
    expect(parseHash('')).toEqual({ page: 'colour', anchor: '' });
    expect(parseHash('#/nonsense')).toEqual({ page: 'colour', anchor: '' });
    for (const page of PAGES) expect(parseHash(`#/${page}`).page).toBe(page);
  });
});

describe('stateFromSearch', () => {
  it('reads deep links and ignores invalid values', () => {
    expect(stateFromSearch('?lang=ar&dir=ltr&theme=sepia&size=22&spacing=relaxed')).toMatchObject({
      locale: 'ar',
      dirChoice: 'ltr',
      theme: 'sepia',
      fontSize: 22,
      lineSpacing: 'relaxed',
    });
    expect(stateFromSearch('?lang=fr&theme=neon&size=abc&spacing=huge')).toMatchObject({
      locale: 'en',
      dirChoice: 'auto',
      theme: 'light',
      fontSize: READING_FONT_SIZE.default,
      lineSpacing: 'normal',
    });
  });

  it('clamps the reading size to 15-26', () => {
    expect(stateFromSearch('?size=99').fontSize).toBe(READING_FONT_SIZE.max);
    expect(stateFromSearch('?size=3').fontSize).toBe(READING_FONT_SIZE.min);
    expect(Object.keys(LINE_SPACING_FACTOR)).toContain(
      stateFromSearch('?spacing=compact').lineSpacing,
    );
  });
});

describe('showcase dictionary', () => {
  it('has the same keys in Arabic and English and no empty label', () => {
    expect(Object.keys(dictionary.ar).sort()).toEqual(Object.keys(dictionary.en).sort());
    for (const locale of ['ar', 'en'] as const) {
      for (const [key, value] of Object.entries(dictionary[locale])) {
        expect(value.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
      }
    }
  });

  it('actually translates the long copy', () => {
    for (const key of ['colourLead', 'readingLead', 'assetsLead', 'articleLead'] as const) {
      expect(/[؀-ۿ]/u.test(dictionary.ar[key]), key).toBe(true);
      expect(/[؀-ۿ]/u.test(dictionary.en[key]), key).toBe(false);
    }
  });
});

describe('licence vocabulary', () => {
  it('covers all four statuses of docs/design/ASSETS.md', () => {
    expect([...ASSET_STATUSES].sort()).toEqual(
      ['blocked', 'confirmed', 'licence-check', 'pending-confirmation'].sort(),
    );
    for (const status of ASSET_STATUSES) {
      expect(STATUS_TONE[status]).toBeDefined();
      expect(dictionary.en[STATUS_MEANING[status]].length).toBeGreaterThan(0);
      expect(dictionary.en[STATUS_RULE[status]].length).toBeGreaterThan(0);
    }
    expect(STATUS_TONE.blocked).toBe('error');
    expect(STATUS_TONE.confirmed).toBe('sage');
  });

  it('knows every status used by the register', () => {
    for (const asset of allAssets()) expect(ASSET_STATUSES).toContain(asset.status);
  });
});

describe('icon set', () => {
  it('is the 28 icons of the design reference, each once', () => {
    const names = ICONS.map((icon) => icon.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(28);
    for (const required of ['house', 'compass', 'library-big', 'headphones', 'rotate-ccw']) {
      expect(names).toContain(required);
    }
  });
});
