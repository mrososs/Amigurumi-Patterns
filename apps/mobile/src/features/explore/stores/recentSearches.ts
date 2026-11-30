import { ref } from 'vue';
import { defineStore } from 'pinia';
import { createWebStorage, type KeyValueStorage } from '../../../native/storage.ts';

const KEY = 'recentSearches.v1';
const MAX = 8;

function load(storage: KeyValueStorage): string[] {
  const raw = storage.get(KEY);
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .slice(0, MAX);
  } catch {
    return [];
  }
}

/**
 * The reader's last few search words. They stay on this device (never sent to the API or to analytics) and
 * can be cleared at any time.
 */
export const useRecentSearchesStore = defineStore('recentSearches', () => {
  const storage = createWebStorage();
  const items = ref<string[]>(load(storage));

  function persist(): void {
    storage.set(KEY, JSON.stringify(items.value));
  }

  function add(query: string): void {
    const word = query.trim();
    if (!word) return;
    const rest = items.value.filter((item) => item.toLowerCase() !== word.toLowerCase());
    items.value = [word, ...rest].slice(0, MAX);
    persist();
  }

  function clear(): void {
    items.value = [];
    storage.remove(KEY);
  }

  return { items, add, clear };
});
