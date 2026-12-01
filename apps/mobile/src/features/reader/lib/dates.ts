import { formatDate, formatTime, type LocaleCode } from '@amigurumi/localization';

export interface DayLabels {
  today: string;
  yesterday: string;
}

function startOfDay(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
}

/** "Today, 9:40" / "Yesterday" / "24 Nov": the short date style of the notes lists, in the UI numerals. */
export function friendlyDate(
  value: string | number | Date,
  locale: LocaleCode,
  labels: DayLabels,
  now: Date = new Date(),
): string {
  const date = new Date(value);
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000);
  if (days === 0) return `${labels.today}, ${formatTime(date, locale)}`;
  if (days === 1) return labels.yesterday;
  const sameYear = date.getFullYear() === now.getFullYear();
  return formatDate(
    date,
    locale,
    sameYear
      ? { day: 'numeric', month: 'short' }
      : { day: 'numeric', month: 'short', year: 'numeric' },
  );
}
