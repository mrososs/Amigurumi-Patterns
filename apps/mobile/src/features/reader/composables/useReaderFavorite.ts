import { computed, ref, type Ref } from 'vue';
import { useInvalidate } from '@amigurumi/api-client';
import { useFavoriteMutations, useFavoritesQuery } from '../api.ts';

/**
 * Bookmark = favourite. The icon flips immediately (optimistic) and is rolled back when the API refuses.
 * There is no single-favourite lookup in the contract, so "is it saved" is read from the first page of the list.
 */
export function useReaderFavorite(patternId: Ref<string>, signedIn: Ref<boolean>) {
  const list = useFavoritesQuery(signedIn);
  const mutations = useFavoriteMutations();
  const invalidate = useInvalidate();
  const optimistic = ref<boolean | null>(null);

  const saved = computed(
    () =>
      optimistic.value ??
      list.data.value?.items.some((f) => f.favorite.patternId === patternId.value) ??
      false,
  );

  /** Returns the new state, or `null` when the change failed (and was rolled back). */
  async function toggle(): Promise<boolean | null> {
    const next = !saved.value;
    optimistic.value = next;
    try {
      if (next) await mutations.add.mutateAsync({ params: { patternId: patternId.value } });
      else await mutations.remove.mutateAsync({ params: { patternId: patternId.value } });
      await invalidate('listFavorites');
      optimistic.value = null;
      return next;
    } catch {
      optimistic.value = null;
      return null;
    }
  }

  return { saved, toggle };
}
