import { useRouter } from 'vue-router';
import { useRecentSearchesStore } from '../stores/recentSearches.ts';

/** Opens the results screen for a word and remembers it in the (device-only) recent searches. */
export function useSearchNavigation() {
  const router = useRouter();
  const recent = useRecentSearchesStore();

  return async function search(word: string, replace = false): Promise<void> {
    const q = word.trim();
    if (!q) return;
    recent.add(q);
    const target = { path: '/search', query: { q } };
    if (replace) await router.replace(target);
    else await router.push(target);
  };
}
