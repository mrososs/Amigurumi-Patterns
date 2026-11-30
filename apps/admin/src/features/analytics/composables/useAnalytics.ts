import { computed, ref } from 'vue';
import { keepPreviousData } from '@tanstack/vue-query';
import { useApiQuery } from '@amigurumi/api-client';

export type AnalyticsRange = '7d' | '30d' | '90d';
export const RANGES: readonly AnalyticsRange[] = ['7d', '30d', '90d'];

/** Message-key suffix of a range (vue-i18n keys avoid a leading digit). */
export function rangeKey(range: AnalyticsRange): 'd7' | 'd30' | 'd90' {
  return `d${range.slice(0, -1)}` as 'd7' | 'd30' | 'd90';
}

/** Share of opens that ended in a completion, 0 when there were no opens. */
export function completionRate(opens: number, completions: number): number {
  return opens > 0 ? Math.min(1, completions / opens) : 0;
}

export function useAnalytics() {
  const range = ref<AnalyticsRange>('30d');
  const overview = useApiQuery(
    'adminAnalyticsOverview',
    computed(() => ({ query: { range: range.value } })),
    { placeholderData: keepPreviousData },
  );
  return { range, overview };
}
