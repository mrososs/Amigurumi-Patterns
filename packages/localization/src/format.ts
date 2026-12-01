import type { LocaleCode } from './types.ts';

export const LOCALES: readonly LocaleCode[] = ['ar', 'en'];
export const DEFAULT_LOCALE: LocaleCode = 'ar';

export function localeDir(locale: LocaleCode): 'rtl' | 'ltr' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}

/** Intl tags. Arabic uses Arabic-Indic digits in UI chrome; pattern text keeps the author's digits. */
export function intlTag(locale: LocaleCode): string {
  return locale === 'ar' ? 'ar-SA-u-nu-arab' : 'en-US-u-nu-latn';
}

export function formatNumber(
  value: number,
  locale: LocaleCode,
  options?: Intl.NumberFormatOptions,
) {
  return new Intl.NumberFormat(intlTag(locale), options).format(value);
}

export function formatPercent(ratio: number, locale: LocaleCode): string {
  return formatNumber(ratio, locale, { style: 'percent', maximumFractionDigits: 0 });
}

export function formatDate(
  value: string | number | Date,
  locale: LocaleCode,
  options: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' },
): string {
  return new Intl.DateTimeFormat(intlTag(locale), options).format(new Date(value));
}

export function formatTime(value: string | number | Date, locale: LocaleCode): string {
  return new Intl.DateTimeFormat(intlTag(locale), { hour: 'numeric', minute: '2-digit' }).format(
    new Date(value),
  );
}

/** "3 days ago" / "منذ ٣ أيام" with a graceful "just now". */
export function formatRelative(
  value: string | number | Date,
  locale: LocaleCode,
  now = Date.now(),
) {
  const diffSeconds = Math.round((new Date(value).getTime() - now) / 1000);
  const abs = Math.abs(diffSeconds);
  const rtf = new Intl.RelativeTimeFormat(intlTag(locale), { numeric: 'auto' });
  if (abs < 45) return rtf.format(0, 'second');
  if (abs < 3600) return rtf.format(Math.round(diffSeconds / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(diffSeconds / 3600), 'hour');
  if (abs < 86400 * 30) return rtf.format(Math.round(diffSeconds / 86400), 'day');
  return rtf.format(Math.round(diffSeconds / (86400 * 30)), 'month');
}

/** Arabic plural categories mapped onto vue-i18n's six-segment `zero | one | two | few | many | other`. */
export function arabicPluralIndex(count: number): number {
  const n = Math.abs(count);
  if (n === 0) return 0;
  if (n === 1) return 1;
  if (n === 2) return 2;
  const mod100 = n % 100;
  if (mod100 >= 3 && mod100 <= 10) return 3;
  if (mod100 >= 11 && mod100 <= 99) return 4;
  return 5;
}
