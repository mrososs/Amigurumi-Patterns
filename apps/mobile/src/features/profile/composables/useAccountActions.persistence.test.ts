/* eslint-disable vue/one-component-per-file -- a tiny host component runs the composable */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import {
  ApiClientError,
  createPersistentTokenStore,
  serializeSession,
  type Transport,
} from '@amigurumi/api-client';
import { setNativeServices } from '../../../native/index.ts';
import { createFakeSecureSession } from '../../../native/secureSessionFakes.ts';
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
      h('div', [
        h('button', { 'data-testid': 'signout', onClick: () => void actions.signOut() }),
        h('button', { 'data-testid': 'delete', onClick: () => void actions.deleteAccount() }),
      ]);
  },
});

afterEach(() => {
  setNativeServices(null);
});

async function signedIn(transport: Transport) {
  const secure = createFakeSecureSession();
  setNativeServices({ secureSession: secure });
  const tokens = createPersistentTokenStore(secure);
  const mounted = await mountWithApp(Host, {
    transport,
    routes,
    initialRoute: '/settings',
    tokens,
  });
  useSessionStore().setUser(fakeUser);
  tokens.set(fakeTokens, fakeUser.id);
  await tokens.flush();
  // The harness cache collects unused answers at once (gcTime 0): keep them, so "cleared" below means something.
  mounted.harness.queryClient.setDefaultOptions({ queries: { gcTime: Infinity, retry: false } });
  mounted.harness.queryClient.setQueryData(['getMe'], fakeUser);
  mounted.harness.queryClient.setQueryData(['listFavorites'], { items: ['private'] });
  secure.log.length = 0;
  return { ...mounted, secure, tokens };
}

const storedEntry = serializeSession(fakeTokens, fakeUser.id);

describe('signing out', () => {
  it('removes the stored entry BEFORE the network call, even when the call then fails', async () => {
    let storedWhenSent: boolean | null = null;
    let secureRef: Awaited<ReturnType<typeof signedIn>>['secure'] | null = null;
    const transport: Transport = (request) => {
      if (request.operationId === 'logout') {
        storedWhenSent = secureRef?.data.has('session') ?? null;
        return Promise.reject(new ApiClientError({ code: 'network', status: 0 }));
      }
      return reply(503, errorBody('unavailable'));
    };
    const ctx = await signedIn(transport);
    secureRef = ctx.secure;
    expect(ctx.secure.data.get('session')).toBe(storedEntry);

    await ctx.wrapper.get('[data-testid="signout"]').trigger('click');
    await settle();

    expect(storedWhenSent).toBe(false);
    expect(ctx.secure.data.size).toBe(0);
    expect(ctx.secure.log).toContain('clear');
    expect(ctx.tokens.get()).toBeNull();
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(ctx.harness.queryClient.getQueryCache().getAll()).toEqual([]);
    expect(ctx.harness.router.currentRoute.value.path).toBe('/auth/login');
    expect(presentedToasts.at(-1)?.message).toBe('You were signed out');
  });

  it('a refresh during the sign-out call does not bring the token back', async () => {
    const transport: Transport = (request) => {
      if (request.operationId === 'logout') {
        return request.accessToken === 'rotated-access-token'
          ? reply(200, { ok: true })
          : reply(401, errorBody('unauthenticated'));
      }
      if (request.operationId === 'refresh') {
        return reply(200, {
          ...fakeTokens,
          accessToken: 'rotated-access-token',
          refreshToken: 'rotated-refresh-token-xxxxxxxxx',
        });
      }
      return reply(503, errorBody('unavailable'));
    };
    const ctx = await signedIn(transport);
    await ctx.wrapper.get('[data-testid="signout"]').trigger('click');
    await settle();
    expect(ctx.harness.calls.map((c) => c.operationId)).toEqual(['logout', 'refresh', 'logout']);
    expect(ctx.secure.data.size).toBe(0);
    expect(ctx.secure.log.some((entry) => entry.startsWith('set:'))).toBe(false);
  });
});

describe('deleting the account', () => {
  it('removes the stored entry first, then everything else, then goes home', async () => {
    let storedWhenSent: boolean | null = null;
    let secureRef: Awaited<ReturnType<typeof signedIn>>['secure'] | null = null;
    const transport: Transport = (request) => {
      if (request.operationId === 'deleteMe') {
        storedWhenSent = secureRef?.data.has('session') ?? null;
        return reply(200, { ok: true });
      }
      return reply(503, errorBody('unavailable'));
    };
    const ctx = await signedIn(transport);
    secureRef = ctx.secure;

    await ctx.wrapper.get('[data-testid="delete"]').trigger('click');
    await settle();

    expect(storedWhenSent).toBe(false);
    expect(ctx.secure.data.size).toBe(0);
    expect(ctx.tokens.get()).toBeNull();
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(ctx.harness.queryClient.getQueryCache().getAll()).toEqual([]);
    expect(ctx.harness.router.currentRoute.value.path).toBe('/tabs/home');
  });

  it('when deletion fails the reader stays signed in AND the session is stored again', async () => {
    const ctx = await signedIn(() =>
      Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    );
    await ctx.wrapper.get('[data-testid="delete"]').trigger('click');
    await settle();
    await ctx.tokens.flush();

    expect(useSessionStore().isSignedIn).toBe(true);
    expect(ctx.tokens.get()).not.toBeNull();
    expect(ctx.secure.data.get('session')).toBe(storedEntry);
    expect(ctx.harness.router.currentRoute.value.path).toBe('/settings');
    expect(ctx.harness.queryClient.getQueryData(['getMe'])).toEqual(fakeUser);
  });
});
