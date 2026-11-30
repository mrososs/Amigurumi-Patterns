import { computed, ref, shallowRef, watch, type Ref } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { Difficulty, PatternSummary } from '@amigurumi/contracts';
import type { LocaleCode } from '@amigurumi/localization';
import type { PatternFilters } from './filters.ts';

interface PageLike<T> {
  items: readonly T[];
  page: number;
  hasMore: boolean;
  total: number;
}

const PAGE_SIZE = 20;

/**
 * Turns a page-by-page query into one growing list: each fetched page is kept by its number, so "show more"
 * appends instead of replacing. Everything resets when `resetKey` changes (new search word, new filters).
 */
export function useAccumulatedPages<T>(
  source: Ref<PageLike<T> | undefined>,
  resetKey: () => unknown,
  page: Ref<number>,
) {
  const pages = shallowRef<Map<number, readonly T[]>>(new Map());

  watch(resetKey, () => {
    pages.value = new Map();
    page.value = 1;
  });
  watch(
    source,
    (data) => {
      if (!data) return;
      const next = new Map(pages.value);
      next.set(data.page, data.items);
      pages.value = next;
    },
    { immediate: true },
  );

  const items = computed<T[]>(() =>
    [...pages.value.entries()].sort(([a], [b]) => a - b).flatMap(([, list]) => [...list]),
  );
  const total = computed(() => source.value?.total ?? 0);
  const hasMore = computed(() => source.value?.hasMore ?? false);

  function loadMore(): void {
    if (hasMore.value) page.value += 1;
  }

  return { items, total, hasMore, loadMore };
}

/** Patterns of one category, filtered and sorted by the server. */
export function useCategoryPatterns(
  categoryId: Ref<string>,
  filters: Ref<PatternFilters>,
  locale: Ref<LocaleCode>,
) {
  const page = ref(1);
  const query = useApiQuery('listPatterns', () => {
    const difficulty: Difficulty | null = filters.value.difficulty;
    return {
      query: {
        categoryId: categoryId.value,
        locale: locale.value,
        sort: filters.value.sort,
        page: page.value,
        pageSize: PAGE_SIZE,
        ...(difficulty ? { difficulty } : {}),
      },
    };
  });
  const list = useAccumulatedPages<PatternSummary>(
    computed(() => query.data.value),
    () => [categoryId.value, locale.value, filters.value.difficulty, filters.value.sort],
    page,
  );
  return { query, ...list };
}

/** Full-text search. Only runs once there is a word to search for. */
export function useSearchPatterns(word: Ref<string>, locale: Ref<LocaleCode>) {
  const page = ref(1);
  const enabled = computed(() => word.value.trim().length > 0);
  const query = useApiQuery(
    'searchPatterns',
    () => ({
      query: { q: word.value.trim(), locale: locale.value, page: page.value, pageSize: PAGE_SIZE },
    }),
    { enabled },
  );
  const list = useAccumulatedPages<PatternSummary>(
    computed(() => query.data.value),
    () => [word.value.trim(), locale.value],
    page,
  );
  return { query, enabled, ...list };
}
