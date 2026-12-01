import { describe, expect, it } from 'vitest';
import { flattenKeys, messages } from '@amigurumi/localization';

/**
 * Guards the reader and library screens against missing translations: every message key written in their source
 * (`t('reader.voice.play')`, `t(\`library.tabs.${key}\`)`) must exist in BOTH catalogues.
 */
const sources = import.meta.glob<string>(['./**/*.{vue,ts}', '../library/**/*.{vue,ts}'], {
  query: '?raw',
  import: 'default',
  eager: true,
});

/** Keys written as plain strings (ternaries, arrays) in this feature's own namespaces. */
const KEY_LITERAL = /(['"`])((?:reader|library)\.[A-Za-z0-9_.${}]+)\1/g;
const T_CALL = /\bt\(\s*(['"`])([^'"`]+)\1/g;

const en = new Set(flattenKeys(messages.en));
const ar = new Set(flattenKeys(messages.ar));

function used(): { file: string; key: string }[] {
  const found: { file: string; key: string }[] = [];
  for (const [file, text] of Object.entries(sources)) {
    if (file.endsWith('.test.ts')) continue;
    for (const match of text.matchAll(KEY_LITERAL)) found.push({ file, key: match[2] ?? '' });
    for (const match of text.matchAll(T_CALL)) found.push({ file, key: match[2] ?? '' });
  }
  return found;
}

function exists(catalogue: Set<string>, key: string): boolean {
  const dynamic = key.indexOf('${');
  if (dynamic === -1) return catalogue.has(key);
  const prefix = key.slice(0, dynamic);
  return [...catalogue].some((k) => k.startsWith(prefix));
}

describe('reader and library message keys', () => {
  const keys = used();

  it('finds the keys used by the screens', () => {
    expect(keys.length).toBeGreaterThan(100);
  });

  it('only uses keys that exist in English', () => {
    const missing = keys.filter(({ key }) => !exists(en, key));
    expect(missing).toEqual([]);
  });

  it('only uses keys that exist in Arabic', () => {
    const missing = keys.filter(({ key }) => !exists(ar, key));
    expect(missing).toEqual([]);
  });
});
