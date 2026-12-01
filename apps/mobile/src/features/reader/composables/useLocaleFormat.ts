import { computed } from 'vue';
import {
  formatDate,
  formatNumber,
  formatPercent,
  formatRelative,
  formatTime,
  type LocaleCode,
} from '@amigurumi/localization';
import { usePreferencesStore } from '../../../stores/preferences.ts';

/** Locale-aware formatting for UI chrome (Arabic-Indic digits in Arabic). Pattern text keeps the author's digits. */
export function useLocaleFormat() {
  const preferences = usePreferencesStore();
  const locale = computed<LocaleCode>(() => preferences.locale);

  /** `mm:ss` from milliseconds, in the UI numeral system. */
  function clock(ms: number): string {
    const total = Math.max(0, Math.round(ms / 1000));
    const mm = formatNumber(Math.floor(total / 60), locale.value, { minimumIntegerDigits: 2 });
    const ss = formatNumber(total % 60, locale.value, { minimumIntegerDigits: 2 });
    return `${mm}:${ss}`;
  }

  return {
    locale,
    /** Direction of the UI language, to isolate UI strings placed inside a column that follows the pattern language. */
    dir: computed(() => (locale.value === 'ar' ? 'rtl' : 'ltr')),
    number: (value: number, options?: Intl.NumberFormatOptions) =>
      formatNumber(value, locale.value, options),
    percent: (ratio: number) => formatPercent(ratio, locale.value),
    date: (value: string | number | Date, options?: Intl.DateTimeFormatOptions) =>
      formatDate(value, locale.value, options),
    time: (value: string | number | Date) => formatTime(value, locale.value),
    relative: (value: string | number | Date) => formatRelative(value, locale.value),
    clock,
  };
}
