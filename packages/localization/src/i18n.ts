import { createI18n } from 'vue-i18n';
import { DEFAULT_LOCALE, arabicPluralIndex, localeDir } from './format.ts';
import { messages } from './messages.ts';
import type { LocaleCode } from './types.ts';

export function createAppI18n(initial: LocaleCode = DEFAULT_LOCALE) {
  return createI18n({
    legacy: false,
    locale: initial,
    fallbackLocale: 'en',
    // Catalogues are validated by the parity tests; vue-i18n's own deep message typing is not useful here.
    messages: messages as unknown as Record<LocaleCode, Record<string, string>>,
    pluralRules: { ar: arabicPluralIndex },
    missingWarn: import.meta.env.DEV,
    fallbackWarn: false,
  });
}

export type AppI18n = ReturnType<typeof createAppI18n>;

/** Applies `lang` and `dir` to <html>. Call whenever the locale changes. */
export function applyDocumentLocale(locale: LocaleCode, doc: Document = document): void {
  doc.documentElement.lang = locale;
  doc.documentElement.dir = localeDir(locale);
}
