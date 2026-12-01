import { watch } from 'vue';
import { defineStore } from 'pinia';
import { useApiClient, type ApiClient } from '@amigurumi/api-client';
import { useSessionStore } from '../../stores/session.ts';
import { createFavoritesState, type FavoritesApi } from './favoritesState.ts';

/** Adapts the typed API client to what the favourites state needs. */
export function favoritesApiFor(client: ApiClient): FavoritesApi {
  return {
    async list(page, pageSize) {
      const result = await client.call('listFavorites', { query: { page, pageSize } });
      return { ids: result.items.map((item) => item.favorite.patternId), hasMore: result.hasMore };
    },
    async add(patternId) {
      await client.call('addFavorite', { params: { patternId } });
    },
    async remove(patternId) {
      await client.call('removeFavorite', { params: { patternId } });
    },
  };
}

/**
 * The single source of truth for "is this pattern saved". It lives in a pinia store so cards on Home, Explore and
 * the Library, and the bookmark in the reader, always agree. The id set is cleared whenever the signed-in account
 * changes or the reader signs out (all sign-out paths set the session user to `null`).
 */
export const useFavoritesStore = defineStore('favorites', () => {
  const session = useSessionStore();
  let client: ApiClient | null = null;

  const state = createFavoritesState({
    api: () => {
      if (!client) throw new Error('Favourites used before an API client was bound');
      return favoritesApiFor(client);
    },
    isSignedIn: () => session.isSignedIn,
  });

  watch(
    () => session.user?.id ?? null,
    () => {
      state.clear();
    },
  );

  function bind(next: ApiClient): void {
    client = next;
  }

  return { ...state, bind };
});

/**
 * `const favorites = useFavorites()`
 * - `isFavorite(id)`: `true` / `false`, or `undefined` while unknown (show a neutral state, do not guess).
 * - `toggle(id)`: optimistic, rolled back on failure; resolves with `{ ok, favorite | error }`.
 * - `ids`: reactive set of saved pattern ids.
 * - `status`: `idle | loading | ready | error`; `ensureLoaded()` pages through ALL favourites (and can be retried).
 * - `seed(id, detail.favorited, requestStartedAt)`: merge the flag of a fetched pattern (absent never overwrites).
 * - `clear()`: sign-out.
 */
export function useFavorites() {
  const store = useFavoritesStore();
  store.bind(useApiClient());
  return store;
}

export type Favorites = ReturnType<typeof useFavorites>;
