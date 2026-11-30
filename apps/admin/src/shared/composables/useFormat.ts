import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  formatDate,
  formatNumber,
  formatPercent,
  formatRelative,
  type LocaleCode,
} from '@amigurumi/localization';

/** Locale-aware number and date formatting bound to the active interface language. */
export function useFormat() {
  const { locale } = useI18n();
  const code = computed<LocaleCode>(() => (locale.value === 'en' ? 'en' : 'ar'));

  return {
    locale: code,
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(value, code.value, options),
    compact: (value: number) =>
      formatNumber(value, code.value, { notation: 'compact', maximumFractionDigits: 1 }),
    percent: (ratio: number) => formatPercent(ratio, code.value),
    date: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      formatDate(value, code.value, options),
    dateTime: (value: string | number | Date) =>
      formatDate(value, code.value, {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      }),
    shortDate: (value: string | number | Date) =>
      formatDate(value, code.value, { day: 'numeric', month: 'short' }),
    relative: (value: string | number | Date) => formatRelative(value, code.value),
  };
}
