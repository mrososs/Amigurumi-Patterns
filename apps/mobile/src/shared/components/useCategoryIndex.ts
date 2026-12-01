import { computed, shallowRef } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import type { Category, MediaRef } from '@amigurumi/contracts';
import { useDerivedCovers } from './useDerivedCovers.ts';
import { useLocale } from './useLocale.ts';

export interface CategoryIndexOptions {
  /**
   * Look up a cover from the category's own patterns when it has none of its own and the home feed has none either.
   * `true` for every browsable category (home bubbles, Explore grid), or a getter for the ids a screen shows.
   * Off by default, so screens that only need names (search results) cost nothing extra.
   */
  deriveCovers?: true | (() => readonly string[]);
}

/**
 * Categories with their localised names and a cover photograph. The cover is, in order: `Category.cover` when the API
 * sends it (it is optional: older servers omit it, and staging categories had none); a pattern cover of that category
 * in the (cached) home feed; a cover looked up from the category's own patterns (see `useDerivedCovers`); without any
 * of these, or when the picture fails to load (`reportBroken`), the tile shows the quiet brand placeholder.
 */
export function useCategoryIndex(options: CategoryIndexOptions = {}) {
  const { locale } = useLocale();
  const categoriesQuery = useApiQuery('listCategories');
  const feedQuery = useApiQuery('getHomeFeed', () => ({ query: { locale: locale.value } }));

  const categories = computed<Category[]>(() =>
    [...(categoriesQuery.data.value?.items ?? [])].sort((a, b) => a.sortOrder - b.sortOrder),
  );

  /** What readers browse: a category with no published pattern is never offered (it would open an empty page). */
  const visibleCategories = computed(() => categories.value.filter((c) => c.patternCount > 0));

  const feedCovers = computed(() => {
    const map = new Map<string, MediaRef>();
    const feed = feedQuery.data.value;
    if (!feed) return map;
    for (const pattern of [...feed.featured, ...feed.newest, ...feed.popular]) {
      if (pattern.cover && !map.has(pattern.categoryId)) map.set(pattern.categoryId, pattern.cover);
    }
    return map;
  });

  /** Media ids whose picture failed to load on this screen: the next candidate is used instead. */
  const broken = shallowRef<ReadonlySet<string>>(new Set());
  function reportBroken(mediaId: string): void {
    if (!broken.value.has(mediaId)) broken.value = new Set([...broken.value, mediaId]);
  }
  const usable = (media: MediaRef | null | undefined): MediaRef | null =>
    media && !broken.value.has(media.id) ? media : null;

  const ownCover = (categoryId: string) =>
    usable(categories.value.find((c) => c.id === categoryId)?.cover);
  const feedCover = (categoryId: string) => usable(feedCovers.value.get(categoryId));

  // Wait for the feed (it usually covers a few categories) before spending requests on the rest.
  const { derivedCover } = useDerivedCovers(() => {
    const scope = options.deriveCovers;
    if (!scope || !categoriesQuery.isSuccess.value || feedQuery.isPending.value) return [];
    const ids = scope === true ? visibleCategories.value.map((c) => c.id) : scope();
    return ids.filter((id) => ownCover(id) === null && feedCover(id) === null);
  });

  function nameOf(categoryId: string): string {
    const found = categories.value.find((c) => c.id === categoryId);
    return found ? found.name[locale.value] : '';
  }
  function coverOf(categoryId: string): MediaRef | null {
    return ownCover(categoryId) ?? feedCover(categoryId) ?? usable(derivedCover(categoryId));
  }

  return { categories, visibleCategories, nameOf, coverOf, reportBroken, query: categoriesQuery };
}
