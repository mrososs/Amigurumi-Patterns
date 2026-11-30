import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import { CategorySchema, TagSchema, type Category, type Tag } from '@amigurumi/contracts';

/**
 * Categories and tags for the metadata form. The list routes are typed loosely in the route table,
 * so the items are parsed with their entity schemas here.
 */
export function useTaxonomy() {
  const categoriesQuery = useApiQuery('listCategories');
  const tagsQuery = useApiQuery('listTags');

  const categories = computed<readonly Category[]>(() => {
    const parsed = CategorySchema.array().safeParse(categoriesQuery.data.value?.items ?? []);
    return parsed.success ? parsed.data : [];
  });
  const tags = computed<readonly Tag[]>(() => {
    const parsed = TagSchema.array().safeParse(tagsQuery.data.value?.items ?? []);
    return parsed.success ? parsed.data : [];
  });

  return { categories, tags, loading: computed(() => categoriesQuery.isPending.value) };
}
