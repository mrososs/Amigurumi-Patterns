import { computed, reactive, ref, toRef, watch } from 'vue';
import { keepPreviousData } from '@tanstack/vue-query';
import { useApiQuery } from '@amigurumi/api-client';
import type { LicenseStatus, MediaAsset } from '@amigurumi/contracts';
import { useDebounced } from '../../../shared/composables/useDebounced.ts';

export const MEDIA_PAGE_SIZE = 24;

export interface MediaFilters {
  search: string;
  license: '' | LicenseStatus;
  /** Only photos no pattern or category uses (clean-up candidates). */
  unused: boolean;
  page: number;
  view: 'grid' | 'list';
}

/** Library state: server-side search, licence filter and pagination, plus the selected photo. */
export function useMediaList() {
  const filters = reactive<MediaFilters>({
    search: '',
    license: '',
    unused: false,
    page: 1,
    view: 'grid',
  });
  const search = useDebounced(toRef(filters, 'search'), 300);
  const selectedId = ref<string | null>(null);

  watch(
    () => [search.value, filters.license, filters.unused],
    () => {
      filters.page = 1;
    },
  );

  const list = useApiQuery(
    'adminListMedia',
    computed(() => ({
      query: {
        page: filters.page,
        pageSize: MEDIA_PAGE_SIZE,
        ...(search.value.trim() ? { search: search.value.trim() } : {}),
        ...(filters.license ? { license: filters.license } : {}),
        ...(filters.unused ? { unused: 'true' as const } : {}),
      },
    })),
    { placeholderData: keepPreviousData },
  );

  const items = computed<MediaAsset[]>(() => list.data.value?.items ?? []);
  const selected = computed(() => items.value.find((a) => a.id === selectedId.value) ?? null);
  const hasFilters = computed(
    () => search.value.trim() !== '' || filters.license !== '' || filters.unused,
  );

  function select(id: string | null) {
    selectedId.value = id;
  }

  function clearFilters() {
    filters.search = '';
    filters.license = '';
    filters.unused = false;
    filters.page = 1;
  }

  return { filters, list, items, selected, selectedId, select, hasFilters, clearFilters };
}
