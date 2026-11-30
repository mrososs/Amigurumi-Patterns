import { computed, shallowRef } from 'vue';

/** What the favourites state needs from the outside. The pinia store wires these to the real API client. */
export interface FavoritesApi {
  /** One page of `listFavorites` (the contract allows up to 100 per page). */
  list(page: number, pageSize: number): Promise<{ ids: string[]; hasMore: boolean }>;
  /** `addFavorite`: idempotent. */
  add(patternId: string): Promise<void>;
  /** `removeFavorite`: idempotent. */
  remove(patternId: string): Promise<void>;
}

export type FavoritesStatus = 'idle' | 'loading' | 'ready' | 'error';

export type ToggleResult = { ok: true; favorite: boolean } | { ok: false; error: unknown };

export interface FavoritesDeps {
  api: () => FavoritesApi;
  isSignedIn: () => boolean;
  now?: () => number;
}

export const FAVORITES_PAGE_SIZE = 100;
/** Hard stop for a runaway or looping server: 50 pages of 100 = 5000 saved patterns. */
export const FAVORITES_MAX_PAGES = 50;

/**
 * Saved-pattern state shared by every screen (cards, reader, library).
 *
 * Rules (the part that is easy to get wrong):
 * - `isFavorite()` is `undefined` while the state of a pattern is unknown (list not loaded, no per-pattern fact yet).
 * - The full list is loaded page by page (`ensureLoaded`), never "the first 100".
 * - `seed()` merges `PatternDetail.favorited`. An ABSENT value (anonymous, older server) never overwrites anything.
 *   A value that was requested BEFORE the reader's own latest toggle (or while a toggle is in flight) is stale and ignored,
 *   so a late `false` cannot undo a more recent optimistic save.
 * - `toggle()` is optimistic with rollback, and serialised per pattern so the server sees the changes in order.
 * - `clear()` (sign-out, session lost, another account) drops everything and discards loads still in flight.
 */
export function createFavoritesState(deps: FavoritesDeps) {
  const now = deps.now ?? (() => Date.now());

  const idSet = shallowRef<ReadonlySet<string>>(new Set());
  /** Patterns whose state is known individually (toggled or seeded) even though the list is not loaded. */
  const known = shallowRef<ReadonlySet<string>>(new Set());
  const status = shallowRef<FavoritesStatus>('idle');
  const error = shallowRef<unknown>(null);
  /** False when the page cap was hit: a missing id then proves nothing. */
  const complete = shallowRef(true);

  const inflight = new Map<string, number>();
  const lastChange = new Map<string, number>();
  const version = new Map<string, number>();
  const queues = new Map<string, Promise<unknown>>();
  let loading: Promise<void> | null = null;
  let epoch = 0;

  const ids = computed(() => idSet.value);

  function setMembership(patternId: string, favorite: boolean, individually: boolean): void {
    const next = new Set(idSet.value);
    if (favorite) next.add(patternId);
    else next.delete(patternId);
    idSet.value = next;
    if (individually && !known.value.has(patternId))
      known.value = new Set(known.value).add(patternId);
  }

  function isFavorite(patternId: string): boolean | undefined {
    if (!deps.isSignedIn()) return false;
    if (idSet.value.has(patternId)) return true;
    if (known.value.has(patternId)) return false;
    if (status.value === 'ready' && complete.value) return false;
    return undefined;
  }

  /**
   * Merge the `favorited` flag of a fetched pattern. `requestedAt` is when that request was STARTED.
   * Anything that is not a boolean is ignored.
   */
  function seed(
    patternId: string,
    favorited: boolean | undefined,
    requestedAt: number = now(),
  ): void {
    if (typeof favorited !== 'boolean' || !deps.isSignedIn()) return;
    if ((inflight.get(patternId) ?? 0) > 0) return;
    if ((lastChange.get(patternId) ?? -Infinity) >= requestedAt) return;
    setMembership(patternId, favorited, true);
  }

  function ensureLoaded(): Promise<void> {
    if (!deps.isSignedIn()) return Promise.resolve();
    if (status.value === 'ready') return Promise.resolve();
    if (loading) return loading;

    const startedAt = now();
    const myEpoch = epoch;
    status.value = 'loading';
    error.value = null;

    loading = (async () => {
      try {
        const collected = new Set<string>();
        let page = 1;
        let more = true;
        while (more && page <= FAVORITES_MAX_PAGES) {
          const result = await deps.api().list(page, FAVORITES_PAGE_SIZE);
          if (myEpoch !== epoch) return;
          for (const id of result.ids) collected.add(id);
          more = result.hasMore;
          page += 1;
        }
        if (myEpoch !== epoch) return;
        // Changes the reader made while the pages were loading are newer than what the server listed.
        for (const [id, at] of lastChange) {
          if ((inflight.get(id) ?? 0) > 0 || at >= startedAt) {
            if (idSet.value.has(id)) collected.add(id);
            else collected.delete(id);
          }
        }
        idSet.value = collected;
        complete.value = !more;
        status.value = 'ready';
      } catch (cause) {
        if (myEpoch !== epoch) return;
        error.value = cause;
        status.value = 'error';
      } finally {
        if (myEpoch === epoch) loading = null;
      }
    })();
    return loading;
  }

  async function sync(patternId: string, favorite: boolean): Promise<void> {
    if (favorite) await deps.api().add(patternId);
    else await deps.api().remove(patternId);
  }

  function toggle(patternId: string): Promise<ToggleResult> {
    if (!deps.isSignedIn())
      return Promise.resolve({ ok: false, error: new Error('not signed in') });

    const before = isFavorite(patternId);
    const wasKnown = known.value.has(patternId);
    const next = !(before ?? false);
    const myVersion = (version.get(patternId) ?? 0) + 1;
    const myEpoch = epoch;
    version.set(patternId, myVersion);
    inflight.set(patternId, (inflight.get(patternId) ?? 0) + 1);
    lastChange.set(patternId, now());
    setMembership(patternId, next, true);

    const run = (queues.get(patternId) ?? Promise.resolve()).then(
      async (): Promise<ToggleResult> => {
        try {
          await sync(patternId, next);
          return { ok: true, favorite: next };
        } catch (cause) {
          // Roll back only if the reader has not toggled again in the meantime and the account is unchanged.
          if (myEpoch === epoch && version.get(patternId) === myVersion) {
            setMembership(patternId, before ?? false, false);
            if (!wasKnown) {
              const rest = new Set(known.value);
              rest.delete(patternId);
              known.value = rest;
            }
          }
          return { ok: false, error: cause };
        } finally {
          if (myEpoch === epoch) {
            inflight.set(patternId, Math.max(0, (inflight.get(patternId) ?? 1) - 1));
            lastChange.set(patternId, now());
          }
        }
      },
    );
    queues.set(patternId, run);
    return run;
  }

  function clear(): void {
    epoch += 1;
    idSet.value = new Set();
    known.value = new Set();
    status.value = 'idle';
    error.value = null;
    complete.value = true;
    inflight.clear();
    lastChange.clear();
    version.clear();
    queues.clear();
    loading = null;
  }

  return {
    ids,
    status: computed(() => status.value),
    error: computed(() => error.value),
    isFavorite,
    seed,
    ensureLoaded,
    toggle,
    clear,
  };
}

export type FavoritesState = ReturnType<typeof createFavoritesState>;
