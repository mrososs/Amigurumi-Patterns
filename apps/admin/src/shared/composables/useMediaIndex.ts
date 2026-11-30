import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { MediaAsset } from '@amigurumi/contracts';

/** The first 100 library photos by id: enough to show covers and offer them in pickers. */
export function useMediaIndex() {
  const query = useApiQuery('adminListMedia', { query: { pageSize: 100 } });
  const items = computed<MediaAsset[]>(() => query.data.value?.items ?? []);
  const byId = computed(() => new Map(items.value.map((a) => [a.id, a] as const)));
  return { query, items, byId };
}
