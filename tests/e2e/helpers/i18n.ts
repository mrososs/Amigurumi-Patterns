// Reads UI labels from the real message catalogues so specs select controls by the text users see,
// in both languages, and stay correct when copy changes. Imports `messages.ts` only (no vue-i18n runtime).
import { messages } from '../../../packages/localization/src/messages.ts';
import type { Locale } from './page';

export function label(
  locale: Locale,
  key: string,
  params: Record<string, string | number> = {},
): string {
  let node: unknown = messages[locale];
  for (const part of key.split('.')) {
    if (typeof node !== 'object' || node === null) throw new Error(`Missing message ${key}`);
    node = (node as Record<string, unknown>)[part];
  }
  if (typeof node !== 'string') throw new Error(`Message ${key} is not a string`);
  // vue-i18n pipe plurals are not used for the labels specs need
  return node.replace(/\{(\w+)\}/g, (_, name: string) => String(params[name] ?? ''));
}

/** Exact, escaped name matcher for Playwright `getByRole(..., { name })`. */
export function exact(text: string): RegExp {
  return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`);
}
