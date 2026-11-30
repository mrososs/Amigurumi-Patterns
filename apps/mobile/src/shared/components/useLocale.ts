import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDate, formatNumber, formatRelative, type LocaleCode } from '@amigurumi/localization';

/**
 * Translator plus locale-aware formatters for UI chrome. Numerals follow the language (Arabic-Indic in Arabic,
 * Western in English); pattern text keeps the author's digits and never goes through here.
 */
export function useLocale() {
  const { t, locale } = useI18n();
  const code = computed<LocaleCode>(() => (locale.value === 'ar' ? 'ar' : 'en'));
  const dir = computed(() => (code.value === 'ar' ? 'rtl' : 'ltr'));

  return {
    t,
    locale: code,
    dir,
    n: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(value, code.value, options),
    date: (value: string | number | Date) => formatDate(value, code.value),
    relative: (value: string | number | Date) => formatRelative(value, code.value),
  };
}
