import { describe, expect, it } from 'vitest';
import {
  applyDocumentLocale,
  arabicPluralIndex,
  createAppI18n,
  flattenKeys,
  formatNumber,
  localeDir,
  messages,
} from './index.ts';

describe('message catalogues', () => {
  it('have identical keys in Arabic and English', () => {
    const en = flattenKeys(messages.en).sort();
    const ar = flattenKeys(messages.ar).sort();
    expect(ar).toEqual(en);
  });

  it('contain no empty strings', () => {
    for (const locale of ['ar', 'en'] as const) {
      const walk = (node: unknown, path: string) => {
        if (typeof node === 'string')
          expect(node.trim().length, `${locale}:${path}`).toBeGreaterThan(0);
        else if (typeof node === 'object' && node !== null)
          for (const [k, v] of Object.entries(node)) walk(v, `${path}.${k}`);
      };
      walk(messages[locale], '');
    }
  });

  it('keeps the same {placeholders} in both languages', () => {
    const placeholders = (s: string) =>
      [...new Set([...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
    const get = (tree: unknown, key: string): string =>
      key
        .split('.')
        .reduce<unknown>((n, part) => (n as Record<string, unknown>)[part], tree) as string;
    for (const key of flattenKeys(messages.en)) {
      expect(placeholders(get(messages.ar, key)), key).toEqual(placeholders(get(messages.en, key)));
    }
  });

  it('has a translation for every API error code', () => {
    const codes = [
      'validation_failed',
      'unauthenticated',
      'forbidden',
      'not_found',
      'conflict',
      'revision_conflict',
      'content_unsafe',
      'payload_too_large',
      'unsupported_media_type',
      'rate_limited',
      'internal_error',
      'unavailable',
    ];
    const errors = messages.en.errors as Record<string, string>;
    for (const code of codes) expect(errors[code], code).toBeTruthy();
  });
});

describe('locale helpers', () => {
  it('maps locale to direction', () => {
    expect(localeDir('ar')).toBe('rtl');
    expect(localeDir('en')).toBe('ltr');
  });

  it('formats UI numerals per language (Arabic-Indic vs Western)', () => {
    expect(formatNumber(12, 'ar')).toBe('١٢');
    expect(formatNumber(12, 'en')).toBe('12');
  });

  it('selects the right Arabic plural form', () => {
    expect([0, 1, 2, 3, 10, 11, 99, 100].map(arabicPluralIndex)).toEqual([0, 1, 2, 3, 3, 4, 4, 5]);
  });

  it('pluralises minutes in both languages', () => {
    const i18n = createAppI18n('en');
    const t = i18n.global.t;
    expect(t('time.minutes', { n: 1 }, { plural: 1 })).toBe('1 minute');
    expect(t('time.minutes', { n: 5 }, { plural: 5 })).toBe('5 minutes');
    i18n.global.locale.value = 'ar';
    expect(t('time.minutes', { n: 2 }, { plural: 2 })).toBe('دقيقتان');
    expect(t('time.minutes', { n: 7 }, { plural: 7 })).toBe('7 دقائق');
  });

  it('sets lang and dir on the document', () => {
    applyDocumentLocale('ar');
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');
    applyDocumentLocale('en');
    expect(document.documentElement.dir).toBe('ltr');
  });
});
