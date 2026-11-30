import { computed, reactive, toRef, watch } from 'vue';
import { keepPreviousData } from '@tanstack/vue-query';
import { useApiQuery } from '@amigurumi/api-client';
import { useDebounced } from '../../../shared/composables/useDebounced.ts';
import type { PatternFilters, PatternSortKey, StatusTab } from '../types.ts';

export const PATTERN_PAGE_SIZE = 20;

/** Filter, sort and page state of the patterns table. Every change is a server-side query. */
export function usePatternList() {
  const filters = reactive<PatternFilters>({
    search: '',
    status: 'all',
    locale: '',
    categoryId: '',
    sort: 'updated',
    page: 1,
  });
  const search = useDebounced(toRef(filters, 'search'), 300);

  // Any filter change goes back to the first page.
  watch(
    () => [search.value, filters.status, filters.locale, filters.categoryId, filters.sort],
    () => {
      filters.page = 1;
    },
  );

  const input = computed(() => ({
    query: {
      page: filters.page,
      pageSize: PATTERN_PAGE_SIZE,
      sort: filters.sort,
      ...(search.value.trim() ? { search: search.value.trim() } : {}),
      ...(filters.status !== 'all' ? { status: filters.status } : {}),
      ...(filters.locale ? { locale: filters.locale } : {}),
      ...(filters.categoryId ? { categoryId: filters.categoryId } : {}),
    },
  }));

  const list = useApiQuery('adminListPatterns', input, {
    placeholderData: keepPreviousData,
  });

  const hasFilters = computed(
    () =>
      search.value.trim() !== '' ||
      filters.status !== 'all' ||
      filters.locale !== '' ||
      filters.categoryId !== '',
  );

  function clearFilters() {
    filters.search = '';
    filters.status = 'all';
    filters.locale = '';
    filters.categoryId = '';
    filters.page = 1;
  }

  function setSort(key: PatternSortKey) {
    filters.sort = key;
  }

  function setStatus(status: StatusTab) {
    filters.status = status;
  }

  return { filters, list, hasFilters, clearFilters, setSort, setStatus };
}
