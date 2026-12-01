import { computed, watch, type Ref } from 'vue';
import { useInvalidate } from '@amigurumi/api-client';
import type { PatternDetail } from '@amigurumi/contracts';
import { useFavorites } from '../../../shared/favorites/useFavorites.ts';

/**
 * Bookmark = favourite, through the shared favourites store (the same one the cards use).
 * - Loads the COMPLETE list of saved patterns (all pages), so the bookmark is right however many patterns are saved.
 * - Merges `PatternDetail.favorited` when the server sends a boolean; an absent flag never changes anything.
 * - Toggling is optimistic and rolled back when the API refuses.
 */
export function useReaderFavorite(
  patternId: Ref<string>,
  signedIn: Ref<boolean>,
  detail: Ref<PatternDetail | null>,
  /** When the request that produced `detail` was started (a late stale `false` must not undo a newer save). */
  requestedAt: Ref<number>,
) {
  const favorites = useFavorites();
  const invalidate = useInvalidate();

  watch(
    signedIn,
    (isSignedIn) => {
      if (isSignedIn) void favorites.ensureLoaded();
    },
    { immediate: true },
  );
  watch(
    [detail, signedIn],
    ([pattern, isSignedIn]) => {
      if (pattern && isSignedIn) favorites.seed(pattern.id, pattern.favorited, requestedAt.value);
    },
    { immediate: true },
  );

  const state = computed(() => favorites.isFavorite(patternId.value));
  /** Filled bookmark only when the pattern is known to be saved. */
  const saved = computed(() => state.value === true);
  /** The list could not be read: the bookmark is not trustworthy until a retry succeeds. */
  const loadFailed = computed(
    () => signedIn.value && favorites.status === 'error' && state.value === undefined,
  );

  /** Returns the new state, or `null` when the change failed (and was rolled back). */
  async function toggle(): Promise<
    { ok: true; favorite: boolean } | { ok: false; error: unknown }
  > {
    const result = await favorites.toggle(patternId.value);
    if (result.ok) void invalidate('listFavorites');
    return result;
  }

  return { saved, state, loadFailed, toggle, retryLoad: () => favorites.ensureLoaded() };
}
