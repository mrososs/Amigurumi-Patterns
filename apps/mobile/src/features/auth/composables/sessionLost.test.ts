import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter } from 'vue-router';
import { createApiClient, createMemoryTokenStore } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeTokens,
  fakeUser,
  mountWithApp,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import LoginPage from '../pages/LoginPage.vue';
import { SESSION_EXPIRED_REASON, handleSessionLost } from './sessionLost.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });

async function routerAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/:rest(.*)*', component: Blank }],
  });
  await router.push(path);
  return router;
}

describe('handleSessionLost', () => {
  it('forgets the user and cached private data, then opens sign-in with a notice and the redirect', async () => {
    setActivePinia(createPinia());
    const session = useSessionStore();
    session.setUser(fakeUser);
    const router = await routerAt('/tabs/library?tab=notes');
    const clear = vi.fn();

    await handleSessionLost(router, session, clear);

    expect(session.isSignedIn).toBe(false);
    expect(clear).toHaveBeenCalledOnce();
    const route = router.currentRoute.value;
    expect(route.path).toBe('/auth/login');
    expect(route.query.reason).toBe(SESSION_EXPIRED_REASON);
    expect(route.query.redirect).toBe('/tabs/library?tab=notes');
  });

  it('does not set a redirect when the reader was already on an account screen', async () => {
    setActivePinia(createPinia());
    const router = await routerAt('/auth/login');
    await handleSessionLost(router, useSessionStore(), vi.fn());
    expect(router.currentRoute.value.query.redirect).toBeUndefined();
    expect(router.currentRoute.value.query.reason).toBe(SESSION_EXPIRED_REASON);
  });

  it('is what the API client triggers when the refresh token is rejected for good', async () => {
    setActivePinia(createPinia());
    const session = useSessionStore();
    session.setUser(fakeUser);
    const router = await routerAt('/notifications');
    const tokens = createMemoryTokenStore();
    tokens.set(fakeTokens);
    const client = createApiClient({
      tokens,
      transport: () => reply(401, errorBody('unauthenticated')),
      onSessionLost: () => {
        void handleSessionLost(router, session, () => undefined);
      },
    });

    await expect(client.call('getMe')).rejects.toMatchObject({ code: 'unauthenticated' });
    await settle();

    expect(tokens.get()).toBeNull();
    expect(session.isSignedIn).toBe(false);
    const route = router.currentRoute.value;
    expect(route.path).toBe('/auth/login');
    expect(route.query).toEqual({ reason: SESSION_EXPIRED_REASON, redirect: '/notifications' });
  });
});

describe('sign-in after a lost session', () => {
  it('explains why the reader is back at sign-in (translated)', async () => {
    const { wrapper } = await mountWithApp(LoginPage, {
      transport: () => reply(503, errorBody('unavailable')),
      initialRoute: '/auth/login?reason=session-expired&redirect=%2Ftabs%2Flibrary',
      locale: 'ar',
    });
    expect(wrapper.get('[data-testid="session-expired"]').text()).toBe(
      'انتهت جلستك. سجّلي الدخول مرة أخرى للمتابعة.',
    );
  });

  it('shows no notice on a normal visit', async () => {
    const { wrapper } = await mountWithApp(LoginPage, {
      transport: () => reply(503, errorBody('unavailable')),
      initialRoute: '/auth/login',
    });
    expect(wrapper.find('[data-testid="session-expired"]').exists()).toBe(false);
  });
});
