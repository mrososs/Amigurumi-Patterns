import { computed } from 'vue';
import { useApiQuery } from '@amigurumi/api-client';
import { useCategoryIndex } from '../../../shared/components/useCategoryIndex.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSessionStore } from '../../../stores/session.ts';

/**
 * Everything the home screen shows: the feed for the current language, the reader's in-progress pattern and the
 * unread-notification flag (both only for signed-in readers).
 */
export function useHomeFeed() {
  const { locale } = useLocale();
  const session = useSessionStore();
  const signedIn = computed(() => session.isSignedIn);

  const feed = useApiQuery('getHomeFeed', () => ({ query: { locale: locale.value } }));
  const index = useCategoryIndex({ deriveCovers: true });

  const progress = useApiQuery(
    'listProgress',
    { query: { state: 'in-progress', page: 1, pageSize: 1 } },
    { enabled: signedIn },
  );
  const unread = useApiQuery('getUnreadCount', undefined, { enabled: signedIn });

  const hero = computed(() => feed.data.value?.featured[0]);
  const featured = computed(() => feed.data.value?.featured.slice(1) ?? []);
  const newest = computed(() => feed.data.value?.newest ?? []);
  const isEmpty = computed(() => feed.isSuccess.value && !hero.value && newest.value.length === 0);
  const resume = computed(() => progress.data.value?.items[0]);
  const hasUnread = computed(() => (unread.data.value?.count ?? 0) > 0);

  async function refresh(): Promise<void> {
    await Promise.all([
      feed.refetch(),
      index.query.refetch(),
      signedIn.value ? progress.refetch() : Promise.resolve(),
      signedIn.value ? unread.refetch() : Promise.resolve(),
    ]);
  }

  return { feed, index, hero, featured, newest, isEmpty, resume, hasUnread, refresh };
}
