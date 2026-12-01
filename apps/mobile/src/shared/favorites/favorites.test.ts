import { createPinia, setActivePinia } from 'pinia';
import { describe, expect, it, vi } from 'vitest';
import type { User } from '@amigurumi/contracts';
import { useSessionStore } from '../../stores/session.ts';
import { createFavoritesState, FAVORITES_MAX_PAGES, type FavoritesApi } from './favoritesState.ts';
import { useFavoritesStore } from './useFavorites.ts';

const id = (n: number) => `0197a1f0-0000-7000-8000-${String(n).padStart(12, '0')}`;

function fakeApi(total = 0, overrides: Partial<FavoritesApi> = {}) {
  const calls = { list: [] as number[], add: [] as string[], remove: [] as string[] };
  const api: FavoritesApi = {
    list(page, pageSize) {
      calls.list.push(page);
      const start = (page - 1) * pageSize;
      const ids = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, i) =>
        id(start + i + 1),
      );
      return Promise.resolve({ ids, hasMore: start + pageSize < total });
    },
    add(patternId) {
      calls.add.push(patternId);
      return Promise.resolve();
    },
    remove(patternId) {
      calls.remove.push(patternId);
      return Promise.resolve();
    },
    ...overrides,
  };
  return { api, calls };
}

function state(api: FavoritesApi, signedIn = true) {
  let clock = 1000;
  const now = () => (clock += 10);
  return createFavoritesState({ api: () => api, isSignedIn: () => signedIn, now });
}

describe('favourites: loading every page', () => {
  it('pages through ALL favourites, not just the first 100', async () => {
    const { api, calls } = fakeApi(250);
    const favorites = state(api);
    expect(favorites.status.value).toBe('idle');
    const loading = favorites.ensureLoaded();
    expect(favorites.status.value).toBe('loading');
    await loading;
    expect(calls.list).toEqual([1, 2, 3]);
    expect(favorites.status.value).toBe('ready');
    expect(favorites.ids.value.size).toBe(250);
    expect(favorites.isFavorite(id(250))).toBe(true);
    expect(favorites.isFavorite(id(251))).toBe(false); // known: the whole list was read
  });

  it('shares one load between callers and does not reload once ready', async () => {
    const { api, calls } = fakeApi(5);
    const favorites = state(api);
    await Promise.all([favorites.ensureLoaded(), favorites.ensureLoaded()]);
    await favorites.ensureLoaded();
    expect(calls.list).toEqual([1]);
  });

  it('stops after the page cap and then refuses to claim a missing id is unsaved', async () => {
    const list = vi.fn(() => Promise.resolve({ ids: [id(1)], hasMore: true }));
    const favorites = state(fakeApi(0, { list }).api);
    await favorites.ensureLoaded();
    expect(list).toHaveBeenCalledTimes(FAVORITES_MAX_PAGES);
    expect(favorites.isFavorite(id(1))).toBe(true);
    expect(favorites.isFavorite(id(999))).toBeUndefined();
  });

  it('reports an error and can be retried', async () => {
    let fail = true;
    const { api } = fakeApi(3, {
      list: (page) =>
        fail
          ? Promise.reject(new Error('offline'))
          : Promise.resolve({ ids: [id(page)], hasMore: false }),
    });
    const favorites = state(api);
    await favorites.ensureLoaded();
    expect(favorites.status.value).toBe('error');
    expect(favorites.isFavorite(id(1))).toBeUndefined(); // unknown, not "not saved"
    fail = false;
    await favorites.ensureLoaded();
    expect(favorites.status.value).toBe('ready');
    expect(favorites.isFavorite(id(1))).toBe(true);
  });

  it('is unknown before loading and for a guest it is simply not saved', () => {
    const { api } = fakeApi(3);
    expect(state(api).isFavorite(id(1))).toBeUndefined();
    const guest = state(api, false);
    expect(guest.isFavorite(id(1))).toBe(false);
  });

  it('keeps a toggle made while the list was loading', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { api } = fakeApi(0, {
      list: async () => {
        await gate;
        return { ids: [id(1)], hasMore: false };
      },
    });
    const favorites = state(api);
    const loading = favorites.ensureLoaded();
    await favorites.toggle(id(2)); // saved while the server list (which lacks it) is still in flight
    release();
    await loading;
    expect(favorites.isFavorite(id(2))).toBe(true);
    expect(favorites.isFavorite(id(1))).toBe(true);
  });
});

describe('favourites: seeding from PatternDetail.favorited', () => {
  it('applies true and false', () => {
    const favorites = state(fakeApi().api);
    favorites.seed(id(1), true, 0);
    favorites.seed(id(2), false, 0);
    expect(favorites.isFavorite(id(1))).toBe(true);
    expect(favorites.isFavorite(id(2))).toBe(false);
  });

  it('an ABSENT value never overwrites a known state', () => {
    const favorites = state(fakeApi().api);
    favorites.seed(id(1), true, 0);
    favorites.seed(id(1), undefined, 1e9);
    expect(favorites.isFavorite(id(1))).toBe(true);
    // ...and does not invent a state for an unknown one
    favorites.seed(id(2), undefined, 1e9);
    expect(favorites.isFavorite(id(2))).toBeUndefined();
  });

  it('a stale false (requested before the latest toggle) cannot undo an optimistic save', async () => {
    const favorites = state(fakeApi().api);
    const requestedAt = 1; // the pattern request started before the reader tapped save
    await favorites.toggle(id(1));
    favorites.seed(id(1), false, requestedAt);
    expect(favorites.isFavorite(id(1))).toBe(true);
    // a response from a request started after the toggle is trusted
    favorites.seed(id(1), false, 10_000);
    expect(favorites.isFavorite(id(1))).toBe(false);
  });

  it('is ignored while a toggle is in flight', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { api } = fakeApi(0, { add: () => gate });
    const favorites = state(api);
    const pending = favorites.toggle(id(1));
    favorites.seed(id(1), false, 10_000);
    expect(favorites.isFavorite(id(1))).toBe(true);
    release();
    await pending;
  });

  it('is ignored for guests', () => {
    const favorites = state(fakeApi().api, false);
    favorites.seed(id(1), true, 0);
    expect(favorites.ids.value.size).toBe(0);
  });
});

describe('favourites: toggle', () => {
  it('saves optimistically and calls addFavorite, then removeFavorite', async () => {
    const { api, calls } = fakeApi();
    const favorites = state(api);
    const saving = favorites.toggle(id(1));
    expect(favorites.isFavorite(id(1))).toBe(true); // before the request resolved
    expect(await saving).toEqual({ ok: true, favorite: true });
    expect(await favorites.toggle(id(1))).toEqual({ ok: true, favorite: false });
    expect(calls.add).toEqual([id(1)]);
    expect(calls.remove).toEqual([id(1)]);
    expect(favorites.isFavorite(id(1))).toBe(false);
  });

  it('rolls back when the request fails', async () => {
    const boom = new Error('server');
    const { api } = fakeApi(0, { add: () => Promise.reject(boom) });
    const favorites = state(api);
    const result = await favorites.toggle(id(1));
    expect(result).toEqual({ ok: false, error: boom });
    expect(favorites.isFavorite(id(1))).toBeUndefined(); // back to unknown, as before
  });

  it('rolls back a removal to saved', async () => {
    const { api } = fakeApi(2, { remove: () => Promise.reject(new Error('429')) });
    const favorites = state(api);
    await favorites.ensureLoaded();
    expect((await favorites.toggle(id(1))).ok).toBe(false);
    expect(favorites.isFavorite(id(1))).toBe(true);
  });

  it('keeps the newer toggle when an older one fails', async () => {
    let rejectFirst: (e: Error) => void = () => undefined;
    let calls = 0;
    const { api } = fakeApi(0, {
      add: () => {
        calls += 1;
        return calls === 1
          ? new Promise<void>((_, reject) => {
              rejectFirst = reject;
            })
          : Promise.resolve();
      },
    });
    const favorites = state(api);
    const first = favorites.toggle(id(1)); // save (will fail)
    const second = favorites.toggle(id(1)); // unsave
    await new Promise((r) => setTimeout(r, 0)); // let the queued request start
    rejectFirst(new Error('network'));
    expect((await first).ok).toBe(false);
    expect((await second).ok).toBe(true);
    expect(favorites.isFavorite(id(1))).toBe(false);
  });

  it('serialises requests for the same pattern so the server sees the intent in order', async () => {
    const order: string[] = [];
    const { api } = fakeApi(0, {
      add: async (p) => {
        await new Promise((r) => setTimeout(r, 15));
        order.push(`add ${p}`);
      },
      remove: (p) => {
        order.push(`remove ${p}`);
        return Promise.resolve();
      },
    });
    const favorites = state(api);
    await Promise.all([favorites.toggle(id(1)), favorites.toggle(id(1))]);
    expect(order).toEqual([`add ${id(1)}`, `remove ${id(1)}`]);
  });

  it('refuses for a guest without calling the API', async () => {
    const { api, calls } = fakeApi();
    const result = await state(api, false).toggle(id(1));
    expect(result.ok).toBe(false);
    expect(calls.add).toEqual([]);
  });
});

describe('favourites store: sign-out clears', () => {
  const user = (n: number): User => ({
    id: id(n),
    email: `u${n}@example.test`,
    displayName: 'U',
    avatarMediaId: null,
    locale: 'en',
    status: 'active',
    emailVerifiedAt: null,
    createdAt: '2026-12-01T10:00:00.000Z',
  });

  it('forgets the saved set when the session ends or the account changes', async () => {
    setActivePinia(createPinia());
    const session = useSessionStore();
    const store = useFavoritesStore();
    store.bind({
      call: (op: string) =>
        Promise.resolve(
          op === 'listFavorites'
            ? {
                items: [{ favorite: { patternId: id(7), createdAt: 'x' }, pattern: {} }],
                hasMore: false,
              }
            : { ok: true },
        ),
    } as never);

    session.setUser(user(1));
    await Promise.resolve();
    await store.ensureLoaded();
    expect(store.isFavorite(id(7))).toBe(true);
    expect(store.ids.size).toBe(1);

    session.setUser(null);
    await Promise.resolve();
    expect(store.status).toBe('idle');
    expect(store.ids.size).toBe(0);
    expect(store.isFavorite(id(7))).toBe(false); // guest

    session.setUser(user(2));
    await Promise.resolve();
    expect(store.isFavorite(id(7))).toBeUndefined(); // a different account starts unknown
  });
});
