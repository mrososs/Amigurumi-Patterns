import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useApiMutation, useApiQuery, useInvalidate } from '@amigurumi/api-client';
import { useSessionStore } from '../../stores/session.ts';
import { useToast } from './useToast.ts';
import { useLocale } from './useLocale.ts';

/**
 * Saved (favourite) state for pattern cards. Guests are sent to sign in; signed-in readers toggle through
 * `addFavorite` / `removeFavorite` and the list is re-fetched afterwards.
 */
export function useSavedPatterns() {
  const session = useSessionStore();
  const router = useRouter();
  const route = useRoute();
  const invalidate = useInvalidate();
  const toast = useToast();
  const { t } = useLocale();

  const favorites = useApiQuery(
    'listFavorites',
    { query: { page: 1, pageSize: 100 } },
    { enabled: computed(() => session.isSignedIn) },
  );
  const saved = computed(
    () => new Set((favorites.data.value?.items ?? []).map((entry) => entry.pattern.id)),
  );

  const add = useApiMutation('addFavorite', { onSuccess: () => invalidate('listFavorites') });
  const remove = useApiMutation('removeFavorite', { onSuccess: () => invalidate('listFavorites') });

  function isSaved(patternId: string): boolean {
    return saved.value.has(patternId);
  }

  async function toggle(patternId: string): Promise<void> {
    if (!session.isSignedIn) {
      toast(t('home.shared.signInToSave'));
      await router.push({ path: '/auth/login', query: { redirect: route.fullPath } });
      return;
    }
    try {
      if (isSaved(patternId)) await remove.mutateAsync({ params: { patternId } });
      else await add.mutateAsync({ params: { patternId } });
    } catch {
      toast(t('home.shared.saveFailed'), 'error');
    }
  }

  return { isSaved, toggle };
}
