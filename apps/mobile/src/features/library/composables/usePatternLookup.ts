import { computed, shallowRef, watch, type Ref } from 'vue';
import { useApiClient, type ApiClient } from '@amigurumi/api-client';
import {
  createPatternLookup,
  type LookupEntry,
  type PatternBrief,
  type PatternLookup,
} from '../lib/patternLookup.ts';

interface Shared {
  lookup: PatternLookup;
  version: ReturnType<typeof shallowRef<number>>;
}
/** One lookup (and cache) per API client: titles are public data, so the cache survives sign-out safely. */
const shared = new WeakMap<ApiClient, Shared>();

function sharedFor(client: ApiClient): Shared {
  const existing = shared.get(client);
  if (existing) return existing;
  const version = shallowRef(0);
  const lookup = createPatternLookup({
    fetchPattern: async (id) => {
      const detail = await client.call('getPattern', { params: { id } });
      return { id: detail.id, title: detail.title, locale: detail.locale, cover: detail.cover };
    },
    onChange: () => {
      version.value += 1;
    },
  });
  const created = { lookup, version };
  shared.set(client, created);
  return created;
}

/**
 * Titles and covers for a list of pattern ids. Patterns the library lists already know are used as they are; the rest are
 * fetched lazily (4 at a time, each once). `resolve(id)` is reactive.
 */
export function usePatternLookup(
  ids: Ref<readonly string[]>,
  known: Ref<ReadonlyMap<string, PatternBrief>>,
) {
  const { lookup, version } = sharedFor(useApiClient());

  watch(
    [ids, known],
    ([list, knownMap]) => {
      for (const pattern of knownMap.values()) lookup.seed(pattern);
      lookup.request(list.filter((id) => !knownMap.has(id)));
    },
    { immediate: true },
  );

  // Re-evaluated whenever the lookup changes (the stamp is read, so the computed depends on it).
  const snapshot = computed(() => ({
    stamp: version.value,
    entries: new Map<string, LookupEntry | undefined>(ids.value.map((id) => [id, lookup.get(id)])),
  }));

  function resolve(id: string): LookupEntry | undefined {
    const knownPattern = known.value.get(id);
    if (knownPattern) return { state: 'ready', pattern: knownPattern };
    return snapshot.value.entries.get(id);
  }

  return {
    resolve,
    retry: (id: string) => {
      lookup.retry(id);
    },
  };
}
