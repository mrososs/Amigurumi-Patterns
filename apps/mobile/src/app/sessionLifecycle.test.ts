import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { QueryClient } from '@tanstack/vue-query';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import {
  createApiClient,
  createPersistentTokenStore,
  serializeSession,
  type ApiClient,
  type ApiResponse,
  type Transport,
} from '@amigurumi/api-client';
import type { AuthTokens, User } from '@amigurumi/contracts';
import { useNotebookStore } from '../features/notebook/composables/useNotebook.ts';
import { emptyFields } from '../features/notebook/lib/model.ts';
import { useFavoritesStore } from '../shared/favorites/useFavorites.ts';
import { createFakeSecureSession } from '../native/secureSessionFakes.ts';
import { errorBody, fakeUser, settle } from '../shared/components/testing.ts';
import { useSessionStore } from '../stores/session.ts';
import { createSessionLifecycle } from './sessionLifecycle.ts';
import { forgetUserState, wipeCredentials } from './userState.ts';

const reader = (id: string): User => ({ ...fakeUser, id, email: `${id}@example.test` });
const ALICE = reader('0190a000-0000-7000-8000-00000000a11c');
const BOB = reader('0190a000-0000-7000-8000-0000000000b0');
const tokens = (n: number): AuthTokens => ({
  accessToken: `access-secret-${n}`,
  accessTokenExpiresAt: '2030-01-01T00:00:00.000Z',
  refreshToken: `refresh-secret-${n}-xxxxxxxxxxxxxxxx`,
  refreshTokenExpiresAt: '2031-01-01T00:00:00.000Z',
});
const reply = (status: number, body: unknown): Promise<ApiResponse> =>
  Promise.resolve({ status, body });
const Blank = defineComponent({ render: () => h('div') });

/** Real pinia, real query client, the real notebook and favourites stores, a persistent token store over a fake Keystore. */
async function setup(transport: Transport) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const secure = createFakeSecureSession();
  const store = createPersistentTokenStore(secure);
  const lifecycle = createSessionLifecycle({ tokens: store, secure });
  const client: ApiClient = createApiClient({
    tokens: store,
    transport,
    onSessionLost: () => {
      lifecycle.onSessionLost();
    },
    onSignIn: (event) => {
      lifecycle.onSignIn(event);
    },
  });
  const queryClient = new QueryClient();
  const session = useSessionStore();
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:rest(.*)*', component: Blank }],
  });
  await router.push('/tabs/library');
  lifecycle.bind({ router, session, queryClient });
  const notebook = useNotebookStore();
  notebook.bind(client, queryClient);
  const favorites = useFavoritesStore();
  favorites.bind(client);
  return { pinia, secure, store, client, queryClient, session, router, notebook, favorites };
}

type Ctx = Awaited<ReturnType<typeof setup>>;

/** Alice holds a draft and cached private answers. (Queued writes and notes are covered by the notebook store's own tests.) */
function aliceHoldsData(ctx: Ctx): void {
  ctx.session.setUser(ALICE);
  ctx.store.set(tokens(1), ALICE.id);
  ctx.notebook.saveDraft('new:note', { ...emptyFields('note'), title: 'Alice draft' });
  ctx.queryClient.setQueryData(['listNotebookNotes', { q: '' }], { pages: [] });
  ctx.queryClient.setQueryData(['listFavorites', 'all'], { items: [{ id: 'alice-fav' }] });
  ctx.queryClient.setQueryData(['getMe'], ALICE);
  ctx.queryClient.setQueryData(['listHighlights', { id: 'p1' }], { items: ['alice-highlight'] });
}

function expectNothingOfAlice(ctx: Ctx): void {
  expect(ctx.queryClient.getQueryCache().getAll()).toEqual([]);
  expect(ctx.notebook.draftCount()).toBe(0);
  expect(ctx.notebook.loadDraft('new:note')).toBeNull();
  expect(ctx.notebook.queueSize()).toBe(0);
  expect(ctx.notebook.unconfirmed).toEqual([]);
  expect(ctx.session.user === null || ctx.session.user.id !== ALICE.id).toBe(true);
}

const loginAs = (user: User, n: number): Transport => {
  return (request) =>
    request.operationId === 'login'
      ? reply(200, { user, tokens: tokens(n) })
      : reply(401, errorBody('unauthenticated'));
};
const credentials = { body: { email: 'b@example.test', password: 'a-long-enough-password' } };

describe('account switch: nothing of account A reaches account B', () => {
  it('signing in as B clears every cache, the notebook (notes, drafts, queue) and the stored tokens belong to B', async () => {
    const ctx = await setup(loginAs(BOB, 9));
    aliceHoldsData(ctx);
    await ctx.store.flush();
    expect(ctx.secure.data.get('session')).toBe(serializeSession(tokens(1), ALICE.id));

    await ctx.client.call('login', credentials); // the client calls `onSignIn` before it stores B's tokens
    await settle();

    expectNothingOfAlice(ctx);
    expect(ctx.secure.data.get('session')).toBe(serializeSession(tokens(9), BOB.id));
    expect([...ctx.secure.data.values()].join()).not.toContain(ALICE.id);
    ctx.session.setUser(BOB);
    expect(ctx.notebook.loadDraft('new:note')).toBeNull();
  });

  it('signing in again as the SAME account keeps its caches', async () => {
    const ctx = await setup(loginAs(ALICE, 9));
    aliceHoldsData(ctx);
    await ctx.client.call('login', credentials);
    await settle();
    expect(ctx.queryClient.getQueryData(['getMe'])).toEqual(ALICE);
    expect(ctx.notebook.draftCount()).toBe(1);
  });

  it('uses the previous account the store held even when the session user is already gone', async () => {
    const ctx = await setup(loginAs(BOB, 9));
    aliceHoldsData(ctx);
    ctx.session.setUser(null);
    ctx.queryClient.setQueryData(['getMe'], ALICE);
    await ctx.client.call('login', credentials);
    expect(ctx.queryClient.getQueryCache().getAll()).toEqual([]);
  });

  it('forgetUserState is what sign-out, deletion, session loss and a switch all use', () => {
    setActivePinia(createPinia());
    const session = useSessionStore();
    session.setUser(ALICE);
    const queryClient = new QueryClient();
    queryClient.setQueryData(['x'], 1);
    forgetUserState({ session, queryClient });
    expect(session.user).toBeNull();
    expect(queryClient.getQueryCache().getAll()).toEqual([]);
  });
});

describe('session lost', () => {
  it('clears stored credentials, every cache and user-scoped store, and opens sign-in exactly once', async () => {
    const ctx = await setup(() => reply(401, errorBody('unauthenticated')));
    aliceHoldsData(ctx);
    await ctx.store.flush();

    await expect(ctx.client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    await settle();

    expect(ctx.secure.data.size).toBe(0);
    expect(ctx.secure.log.filter((entry) => entry === 'clear')).toHaveLength(1);
    expect(ctx.store.get()).toBeNull();
    expectNothingOfAlice(ctx);
    expect(ctx.session.isSignedIn).toBe(false);
    expect(ctx.router.currentRoute.value.path).toBe('/auth/login');
    expect(ctx.router.currentRoute.value.query.reason).toBe('session-expired');
  });

  it('a stale stored token never loops: one rejection, one trip to sign-in', async () => {
    const calls: string[] = [];
    const ctx = await setup((request) => {
      calls.push(request.operationId);
      return reply(401, errorBody('unauthenticated'));
    });
    ctx.store.set(tokens(1), ALICE.id);
    await expect(ctx.client.call('getMe')).rejects.toBeTruthy();
    await expect(ctx.client.call('getMe')).rejects.toBeTruthy();
    await settle();
    expect(calls.filter((c) => c === 'refresh')).toHaveLength(1);
  });
});

describe('wipeCredentials', () => {
  it('empties the token store, the entry and the whole secure storage, and never throws', async () => {
    const secure = createFakeSecureSession({ session: 'x', other: 'y' });
    const store = createPersistentTokenStore(secure);
    store.set(tokens(1), ALICE.id);
    await wipeCredentials(store, secure);
    expect(store.get()).toBeNull();
    expect(secure.data.size).toBe(0);

    secure.failNext = 1;
    await expect(wipeCredentials(store, secure)).resolves.toBeUndefined();
  });
});

describe('what is exposed to devtools and logs', () => {
  it('the pinia session store holds the profile only; no token string is in any store state', async () => {
    const ctx = await setup(loginAs(BOB, 9));
    const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) =>
      vi.spyOn(console, m).mockImplementation(() => undefined),
    );
    await ctx.client.call('login', credentials);
    ctx.session.setUser(BOB);
    await settle();
    expect(JSON.stringify(ctx.pinia.state.value)).not.toContain('secret');
    expect(JSON.stringify(ctx.session.$state)).not.toContain('secret');
    expect(Object.keys(ctx.session.$state)).toEqual(['user']);
    for (const spy of spies) {
      expect(JSON.stringify(spy.mock.calls)).not.toContain('secret');
      spy.mockRestore();
    }
  });
});
