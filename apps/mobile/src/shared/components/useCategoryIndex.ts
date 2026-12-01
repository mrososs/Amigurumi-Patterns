import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { Category, MediaRef } from '@amigurumi/contracts';
import { useLocale } from './useLocale.ts';

/**
 * Categories with their localised names and a cover photograph. The cover is `Category.cover` when the API sends
 * it (it is optional: older servers omit it); otherwise it is borrowed from a pattern of that category in the
 * (cached) home feed; without either, the tile shows the labelled photo placeholder.
 */
export function useCategoryIndex() {
  const { locale } = useLocale();
  const categoriesQuery = useApiQuery('listCategories');
  const feedQuery = useApiQuery('getHomeFeed', () => ({ query: { locale: locale.value } }));

  const categories = computed<Category[]>(() =>
    [...(categoriesQuery.data.value?.items ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
  );

  /** What readers browse: a category with no published pattern is never offered (it would open an empty page). */
  const visibleCategories = computed(() => categories.value.filter((c) => c.patternCount > 0));

  const coverByCategory = computed(() => {
    const map = new Map<string, MediaRef>();
    const feed = feedQuery.data.value;
    if (!feed) return map;
    for (const pattern of [...feed.featured, ...feed.newest, ...feed.popular]) {
      if (pattern.cover && !map.has(pattern.categoryId)) map.set(pattern.categoryId, pattern.cover);
    }
    return map;
  });

  function nameOf(categoryId: string): string {
    const found = categories.value.find((c) => c.id === categoryId);
    return found ? found.name[locale.value] : '';
  }
  function coverOf(categoryId: string): MediaRef | null {
    const own = categories.value.find((c) => c.id === categoryId)?.cover;
    return own ?? coverByCategory.value.get(categoryId) ?? null;
  }

  return { categories, visibleCategories, nameOf, coverOf, query: categoriesQuery };
}
