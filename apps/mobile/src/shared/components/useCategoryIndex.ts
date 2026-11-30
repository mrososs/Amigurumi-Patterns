import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import { CategorySchema, type Category, type MediaRef } from '@amigurumi/contracts';
import { useLocale } from './useLocale.ts';

/**
 * Categories with their localised names and a cover photograph. The categories endpoint only carries a
 * `coverMediaId`, so the cover is borrowed from a pattern of that category in the (cached) home feed;
 * without one the tile shows the labelled photo placeholder.
 */
export function useCategoryIndex() {
  const { locale } = useLocale();
  const categoriesQuery = useApiQuery('listCategories');
  const feedQuery = useApiQuery('getHomeFeed', () => ({ query: { locale: locale.value } }));

  // `CategoryList.items` is typed `unknown[]` by the contract helper, so the items are narrowed with their schema.
  const categories = computed<Category[]>(() => {
    const parsed = CategorySchema.array().safeParse(categoriesQuery.data.value?.items ?? []);
    return parsed.success ? [...parsed.data].sort((a, b) => a.sortOrder - b.sortOrder) : [];
  });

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
    return coverByCategory.value.get(categoryId) ?? null;
  }

  return { categories, nameOf, coverOf, query: categoriesQuery };
}
