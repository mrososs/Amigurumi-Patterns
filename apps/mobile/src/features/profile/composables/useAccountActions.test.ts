/* eslint-disable vue/one-component-per-file -- a tiny host component runs the composable */
import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeTokens,
  fakeUser,
  mountWithApp,
  presentedToasts,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import { useAccountActions } from './useAccountActions.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

const Host = defineComponent({
  setup() {
    const actions = useAccountActions();
    return () =>
      h('button', {
        'data-testid': 'delete',
        onClick: () => void actions.deleteAccount(),
      });
  },
});

async function signedIn(transport: Transport) {
  const mounted = await mountWithApp(Host, { transport, routes, initialRoute: '/settings' });
  useSessionStore().setUser(fakeUser);
  mounted.harness.client.tokens.set(fakeTokens);
  return mounted;
}

describe('deleting the account', () => {
  it('removes the account, forgets the session and goes back to the public home', async () => {
    const transport: Transport = (request) =>
      request.operationId === 'deleteMe'
        ? reply(200, { ok: true })
        : reply(503, errorBody('unavailable'));
    const { wrapper, harness } = await signedIn(transport);

    await wrapper.get('[data-testid="delete"]').trigger('click');
    await settle();

    expect(harness.calls.map((call) => call.operationId)).toEqual(['deleteMe']);
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(harness.client.tokens.get()).toBeNull();
    expect(harness.router.currentRoute.value.path).toBe('/tabs/home');
    expect(presentedToasts.at(-1)?.message).toBe('Your account was deleted');
  });

  it('keeps the reader signed in, and says so, when deletion fails', async () => {
    const transport: Transport = () => reply(500, errorBody('internal_error'));
    const { wrapper, harness } = await signedIn(transport);

    await wrapper.get('[data-testid="delete"]').trigger('click');
    await settle();

    expect(useSessionStore().isSignedIn).toBe(true);
    expect(harness.router.currentRoute.value.path).toBe('/settings');
    expect(presentedToasts.at(-1)?.message).toBe('Something went wrong.');
  });
});
