import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { Category } from '@amigurumi/contracts';
import { useFormat } from './useFormat.ts';

/** Categories (public catalogue route) with names in the interface language, for filters and table cells. */
export function useCategories() {
  const fmt = useFormat();
  const query = useApiQuery('listCategories');

  // The contract types list items as unknown (generic list helper); the client validates them in development.
  const items = computed(() => (query.data.value?.items ?? []) as Category[]);
  const names = computed(
    () => new Map(items.value.map((c) => [c.id, c.name[fmt.locale.value]] as const)),
  );
  const options = computed(() =>
    [...items.value]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((c) => ({ value: c.id, label: c.name[fmt.locale.value] })),
  );

  return { query, items, names, options };
}
