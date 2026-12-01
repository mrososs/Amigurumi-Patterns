import { computed, watch } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';

/**
 * The signed-in reader: fresh profile (`getMe`, mirrored into the session store) and the three counts on the
 * profile card (saved, completed, notes). Counts come from the reader's own private lists.
 */
export function useProfile() {
  const session = useSessionStore();
  const enabled = computed(() => session.isSignedIn);

  const me = useApiQuery('getMe', undefined, { enabled });
  watch(
    () => me.data.value,
    (user) => {
      if (user) session.setUser(user);
    },
  );

  const saved = useApiQuery('listFavorites', { query: { page: 1, pageSize: 1 } }, { enabled });
  const completed = useApiQuery(
    'listProgress',
    { query: { state: 'completed', page: 1, pageSize: 1 } },
    { enabled },
  );
  const notes = useApiQuery('listStickyNotes', undefined, { enabled });

  const user = computed(() => me.data.value ?? session.user);
  const stats = computed(() => ({
    saved: saved.data.value?.total,
    completed: completed.data.value?.total,
    notes: notes.data.value?.items.length,
  }));

  async function refresh(): Promise<void> {
    await Promise.all([me.refetch(), saved.refetch(), completed.refetch(), notes.refetch()]);
  }

  return { me, user, stats, refresh };
}
