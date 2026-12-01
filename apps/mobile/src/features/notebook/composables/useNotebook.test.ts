import { describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { QueryClient } from '@tanstack/vue-query';
import { createRouter, createMemoryHistory } from 'vue-router';
import { defineComponent, h } from 'vue';
import {
  ApiClientError,
  createApiClient,
  createMemoryTokenStore,
  type ApiClient,
  type Transport,
} from '@amigurumi/api-client';
import { createMockBackend } from '@amigurumi/api-client/mock';
import type { User } from '@amigurumi/contracts';
import { handleSessionLost } from '../../auth/composables/sessionLost.ts';
import { fakeUser, settle } from '../../../shared/components/testing.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { emptyFields } from '../lib/model.ts';
import { useNotebookStore } from './useNotebook.ts';

const reader = (id: string): User => ({ ...fakeUser, id, email: `${id}@example.test` });
const ALICE = reader('0190a000-0000-7000-8000-00000000a11c');
const BOB = reader('0190a000-0000-7000-8000-0000000000b0');

/** A store bound to a client whose network is down, so writes stay queued. */
function setup() {
  const pinia = createPinia();
  setActivePinia(pinia);
  const backend = createMockBackend({ latency: 0 });
  let down = true;
  let attempts = 0;
  const transport: Transport = (request) => {
    if (down && request.operationId.includes('Notebook')) {
      attempts += 1;
      throw new ApiClientError({ code: 'network', status: 0 });
    }
    return backend.transport(request);
  };
  const client: ApiClient = createApiClient({ transport, tokens: createMemoryTokenStore() });
  const queryClient = new QueryClient();
  const session = useSessionStore();
  const store = useNotebookStore();
  store.bind(client, queryClient);
  return {
    session,
    store,
    queryClient,
    attempts: () => attempts,
    network: (isDown: boolean) => {
      down = isDown;
    },
  };
}

/** Alice has an unsaved note, a queued write, a draft and cached notebook answers. */
async function aliceWithEverything(ctx: ReturnType<typeof setup>) {
  ctx.session.setUser(ALICE);
  const { id, result } = ctx.store.createNote({
    ...emptyFields('note'),
    title: "Alice's private note",
  });
  await result;
  ctx.store.saveDraft('new:note', { ...emptyFields('note'), title: 'Alice draft' });
  ctx.queryClient.setQueryData(['listNotebookNotes', { q: '' }], { pages: [], pageParams: [] });
  ctx.queryClient.setQueryData(['getNotebookSummary'], { active: 1 });
  ctx.queryClient.setQueryData(['getNotebookNote', { params: { id } }], { id });
  ctx.queryClient.setQueryData(['listFavorites', 'all'], { items: [] });
  return id;
}

function expectNothingLeft(ctx: ReturnType<typeof setup>, id: string) {
  expect(ctx.store.view(id)).toBeUndefined();
  expect(ctx.store.unconfirmed).toEqual([]);
  expect(ctx.store.unsavedCount).toBe(0);
  expect(ctx.store.waiting).toBe(0);
  expect(ctx.store.queueSize()).toBe(0);
  expect(ctx.store.draftCount()).toBe(0);
  expect(ctx.queryClient.getQueryData(['listNotebookNotes', { q: '' }])).toBeUndefined();
  expect(ctx.queryClient.getQueryData(['getNotebookSummary'])).toBeUndefined();
}

describe('notebook state is scoped to the signed-in reader', () => {
  it('holds the first reader’s data while they are signed in (the setup is real)', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);
    expect(ctx.store.view(id)?.status).toBe('unsaved');
    expect(ctx.store.queueSize()).toBe(1);
    expect(ctx.store.draftCount()).toBe(1);
    expect(ctx.store.loadDraft('new:note')?.fields.title).toBe('Alice draft');
  });

  it('account switch: another reader sees no notes, queued writes, drafts or cached answers', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);

    ctx.session.setUser(BOB); // a different account, without a sign-out in between
    expectNothingLeft(ctx, id);
    expect(ctx.store.loadDraft('new:note')).toBeNull();
    // unrelated caches are not this feature's business
    expect(ctx.queryClient.getQueryData(['listFavorites', 'all'])).toBeDefined();

    // Alice's waiting write is never sent under Bob's token, even when the network returns.
    const before = ctx.attempts();
    ctx.network(false);
    await ctx.store.retryAll();
    await settle(4);
    expect(ctx.attempts()).toBe(before);
    ctx.session.setUser(ALICE);
    expect(ctx.store.loadDraft('new:note')).toBeNull();
  });

  it('sign-out clears everything', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);
    ctx.session.setUser(null);
    expectNothingLeft(ctx, id);
  });

  it('session lost (refresh token rejected) clears everything', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);
    const Blank = defineComponent({ render: () => h('div') });
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:rest(.*)*', component: Blank }],
    });
    await router.push('/tabs/notes');
    await handleSessionLost(router, ctx.session, () => {
      ctx.queryClient.clear();
    });
    expectNothingLeft(ctx, id);
    expect(router.currentRoute.value.path).toBe('/auth/login');
  });

  it('account deletion (the same path as sign-out: the user becomes null) clears everything', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);
    // `useAccountActions.deleteAccount` ends with `session.setUser(null)` through `forgetSession`
    ctx.session.setUser(null);
    expectNothingLeft(ctx, id);
  });

  it('signing in as the same reader again keeps nothing that was cleared', async () => {
    const ctx = setup();
    const id = await aliceWithEverything(ctx);
    ctx.session.setUser(null);
    ctx.session.setUser(ALICE);
    expectNothingLeft(ctx, id);
  });
});
