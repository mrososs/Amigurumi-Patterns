import { computed } from 'vue';
import { useApiQuery, useInvalidate } from '@amigurumi/api-client';
import { usePatternCounts } from '../../../shared/composables/usePatternCounts.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';

export const OVERVIEW_RANGE = '30d';

/** Everything the overview needs. Analytics are read only for roles allowed to see them. */
export function useOverviewData() {
  const session = useAdminSessionStore();
  const canSeeAnalytics = session.role === 'owner' || session.role === 'analyst';

  const invalidate = useInvalidate();
  const counts = usePatternCounts();
  const readers = useApiQuery('adminListUsers', { query: { pageSize: 1 } });
  const arPatterns = useApiQuery('adminListPatterns', { query: { pageSize: 1, locale: 'ar' } });
  const enPatterns = useApiQuery('adminListPatterns', { query: { pageSize: 1, locale: 'en' } });
  const recent = useApiQuery('adminListPatterns', {
    query: { pageSize: 4, sort: 'updated' },
  });
  const analytics = useApiQuery(
    'adminAnalyticsOverview',
    { query: { range: OVERVIEW_RANGE } },
    { enabled: canSeeAnalytics },
  );
  // Editors cannot read analytics: they still see which patterns are read most, from the pattern list.
  const byViews = useApiQuery(
    'adminListPatterns',
    { query: { pageSize: 4, sort: 'views', status: 'published' } },
    { enabled: !canSeeAnalytics },
  );

  const popular = computed(() => {
    if (canSeeAnalytics) {
      return (analytics.data.value?.topPatterns ?? []).slice(0, 4).map((p) => ({
        id: p.patternId,
        title: p.title,
        count: p.opens,
      }));
    }
    return (byViews.data.value?.items ?? []).map((p) => ({
      id: p.id,
      title: p.title,
      count: p.views,
    }));
  });

  /** True when the headline numbers could not be loaded: the page shows a retry instead of endless skeletons. */
  const loadFailed = computed(
    () => (readers.isError.value || recent.isError.value) && !recent.data.value,
  );
  const retry = () =>
    invalidate('adminListPatterns', 'adminListUsers', 'adminAnalyticsOverview', 'adminGetSettings');

  return {
    loadFailed,
    retry,
    canSeeAnalytics,
    counts,
    readers,
    languageCounts: computed(() => ({
      ar: arPatterns.data.value?.total ?? 0,
      en: enPatterns.data.value?.total ?? 0,
      loading: arPatterns.isPending.value || enPatterns.isPending.value,
    })),
    recent,
    analytics,
    popular,
    popularLoading: computed(() =>
      canSeeAnalytics ? analytics.isPending.value : byViews.isPending.value,
    ),
    popularIsSample: computed(() => canSeeAnalytics && analytics.data.value?.isSampleData === true),
  };
}
