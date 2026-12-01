import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { useQuery } from '@tanstack/vue-query';
import {
  useApiClient,
  useApiMutation,
  useApiQuery,
  useInvalidate,
  type ApiClientError,
  type CallOutput,
} from '@amigurumi/api-client';
import type { PatternSummary } from '@amigurumi/contracts';
import { fetchAllPages, PAGE_SIZE } from './lib/allPages.ts';

type LibraryFavorite = CallOutput<'listFavorites'>['items'][number];
type LibraryProgressItem = CallOutput<'listProgress'>['items'][number];

/** Data access for the library screens. All calls go through the shared api-client. */

/**
 * Library lists read EVERY page (never the first 100 only). The query key starts with the operation id, so
 * `invalidate('listFavorites')` and `invalidate('listProgress')` refresh them. They are re-read whenever the screen opens.
 */
export function useFavoritesList(enabled: MaybeRefOrGetter<boolean>) {
  const client = useApiClient();
  return useQuery<{ items: LibraryFavorite[] }, ApiClientError>({
    queryKey: ['listFavorites', 'all'],
    queryFn: async () => ({
      items: await fetchAllPages(
        (page) => client.call('listFavorites', { query: { page, pageSize: PAGE_SIZE } }),
        (item) => item.favorite.patternId,
      ),
    }),
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function useProgressList(
  state: 'in-progress' | 'completed',
  enabled: MaybeRefOrGetter<boolean>,
) {
  const client = useApiClient();
  return useQuery<{ items: LibraryProgressItem[] }, ApiClientError>({
    queryKey: ['listProgress', 'all', state],
    queryFn: async () => ({
      items: await fetchAllPages(
        (page) => client.call('listProgress', { query: { page, pageSize: PAGE_SIZE, state } }),
        (item) => item.progress.patternId,
      ),
    }),
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

/** All of the reader's notes across patterns (the contract returns them unpaged). */
export function useAllNotes(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listStickyNotes', undefined, {
    enabled: () => toValue(enabled),
    retry: false,
    // Notes are written elsewhere too (the reader, another device): always re-read when the screen opens.
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function useRemindersList(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listReminders', undefined, {
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function useReminderMutations() {
  const invalidate = useInvalidate();
  const onSuccess = () => invalidate('listReminders');
  return {
    create: useApiMutation('createReminder', { onSuccess }),
    update: useApiMutation('updateReminder', { onSuccess }),
    remove: useApiMutation('deleteReminder', { onSuccess }),
  };
}

export function useNoteMutations() {
  const invalidate = useInvalidate();
  const onSuccess = () => invalidate('listStickyNotes');
  return {
    put: useApiMutation('putStickyNote', { onSuccess }),
    remove: useApiMutation('deleteStickyNote', { onSuccess }),
  };
}

/**
 * Pattern summaries the reader already has on screen elsewhere (saved, in progress, completed). Reminders and notes only
 * carry a pattern id, so this is where their title and cover come from without fetching every article.
 */
export function useKnownPatterns(enabled: MaybeRefOrGetter<boolean>) {
  const favorites = useFavoritesList(enabled);
  const reading = useProgressList('in-progress', enabled);
  const completed = useProgressList('completed', enabled);

  const byId = computed(() => {
    const map = new Map<string, PatternSummary>();
    for (const item of favorites.data.value?.items ?? []) map.set(item.pattern.id, item.pattern);
    for (const item of reading.data.value?.items ?? []) map.set(item.pattern.id, item.pattern);
    for (const item of completed.data.value?.items ?? []) map.set(item.pattern.id, item.pattern);
    return map;
  });
  const list = computed(() => [...byId.value.values()]);
  return { byId, list };
}
