import { watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useFavorites } from '../favorites/useFavorites.ts';
import { useSessionStore } from '../../stores/session.ts';
import { errorMessageKey } from './apiErrors.ts';
import { useLocale } from './useLocale.ts';
import { useToast } from './useToast.ts';

/**
 * Bookmark state for pattern cards and grids. The favourites logic itself lives in `shared/favorites`
 * (one store for the whole app); this adapter only adds what a list screen needs: guests are sent to sign in,
 * a failed save is explained with a translated toast, and the full favourites list is loaded once.
 */
export function useSavedPatterns() {
  const favorites = useFavorites();
  const session = useSessionStore();
  const router = useRouter();
  const route = useRoute();
  const toast = useToast();
  const { t } = useLocale();

  watch(
    () => session.isSignedIn,
    (signedIn) => {
      if (signedIn) void favorites.ensureLoaded();
    },
    { immediate: true },
  );

  /** `true` only when the pattern is known to be saved; unknown counts as not saved. */
  function isSaved(patternId: string): boolean {
    return favorites.isFavorite(patternId) === true;
  }

  async function toggle(patternId: string): Promise<void> {
    if (!session.isSignedIn) {
      toast(t('home.shared.signInToSave'));
      await router.push({ path: '/auth/login', query: { redirect: route.fullPath } });
      return;
    }
    const result = await favorites.toggle(patternId);
    if (!result.ok)
      toast(`${t('home.shared.saveFailed')} ${t(errorMessageKey(result.error))}`, 'error');
  }

  return { isSaved, toggle };
}
