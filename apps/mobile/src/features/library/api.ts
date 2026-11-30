import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { useApiMutation, useApiQuery, useInvalidate } from '@amigurumi/api-client';
import type { PatternSummary } from '@amigurumi/contracts';

/** Data access for the library screens. All calls go through the shared api-client. */

const PAGE = { page: 1, pageSize: 100 } as const;

export function useFavoritesList(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listFavorites', () => ({ query: PAGE }), {
    enabled: () => toValue(enabled),
    retry: false,
  });
}

export function useProgressList(
  state: 'in-progress' | 'completed',
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useApiQuery('listProgress', () => ({ query: { ...PAGE, state } }), {
    enabled: () => toValue(enabled),
    retry: false,
  });
}

/** All of the reader's notes across patterns (the contract returns them unpaged). */
export function useAllNotes(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listStickyNotes', undefined, {
    enabled: () => toValue(enabled),
    retry: false,
  });
}

export function useRemindersList(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listReminders', undefined, {
    enabled: () => toValue(enabled),
    retry: false,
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
