import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { isApiClientError } from '@amigurumi/api-client';
import LoginPage from '../features/auth/pages/LoginPage.vue';
import { createHarness, failure, ok, settle } from '../shared/testing/harness.ts';
import { useAdminSessionStore } from '../stores/session.ts';
import {
  createSessionExpiryHandler,
  guardAdminClient,
  setUnauthorizedHandler,
} from './session-expiry.ts';

const emptyPage = { items: [], page: 1, pageSize: 20, total: 0, hasMore: false };

async function signedInSetup(handlers = {}) {
  const h = createHarness({
    role: 'editor',
    handlers: { adminListPatterns: () => failure('unauthenticated', 401), ...handlers },
  });
  await h.router.push('/patterns?page=2');
  const replace = vi.spyOn(h.router, 'replace');
  setUnauthorizedHandler(createSessionExpiryHandler(h.router, h.queryClient));
  return { h, replace, client: guardAdminClient(h.client) };
}

afterEach(() => {
  setUnauthorizedHandler(null);
  document.body.innerHTML = '';
});

describe('mid-session 401 handling', () => {
  it('signs out locally and redirects to the login page with the expired notice and the old page', async () => {
    const { h, client } = await signedInSetup();
    const error = await client.call('adminListPatterns', { query: {} }).catch((e: unknown) => e);
    // The screen that asked still gets the error, so it can stop waiting.
    expect(isApiClientError(error) && error.status === 401).toBe(true);

    await settle();
    expect(useAdminSessionStore().isSignedIn).toBe(false);
    const route = h.router.currentRoute.value;
    expect(route.path).toBe('/login');
    expect(route.query).toMatchObject({ redirect: '/patterns?page=2', expired: '1' });
  });

  it('acts once even when several requests in flight fail together (no loop)', async () => {
    const { replace, client } = await signedInSetup();
    await Promise.allSettled([
      client.call('adminListPatterns', { query: {} }),
      client.call('adminListPatterns', { query: { page: 2 } }),
      client.call('adminListPatterns', { query: { page: 3 } }),
    ]);
    await settle();
    expect(replace).toHaveBeenCalledTimes(1);

    // A late 401 after the redirect is ignored: the session is already gone.
    await client.call('adminListPatterns', { query: {} }).catch(() => undefined);
    await settle();
    expect(replace).toHaveBeenCalledTimes(1);
  });

  it('does nothing for a 401 while signed out or already on the login page', async () => {
    const h = createHarness({
      handlers: { adminListPatterns: () => failure('unauthenticated', 401) },
    });
    await h.router.push('/login');
    const replace = vi.spyOn(h.router, 'replace');
    setUnauthorizedHandler(createSessionExpiryHandler(h.router, h.queryClient));
    await guardAdminClient(h.client)
      .call('adminListPatterns', { query: {} })
      .catch(() => undefined);
    await settle();
    expect(replace).not.toHaveBeenCalled();
    expect(h.router.currentRoute.value.path).toBe('/login');
  });

  it('treats a wrong password on sign-in as a normal answer, not an expired session', async () => {
    const { h, replace, client } = await signedInSetup({
      adminLogin: () => failure('unauthenticated', 401),
    });
    await client
      .call('adminLogin', { body: { email: 'a@b.test', password: 'x' } })
      .catch(() => undefined);
    await settle();
    expect(replace).not.toHaveBeenCalled();
    expect(useAdminSessionStore().isSignedIn).toBe(true);
    expect(h.router.currentRoute.value.path).toBe('/patterns');
  });

  it('ignores errors that are not 401', async () => {
    const { replace, client } = await signedInSetup({
      adminListPatterns: () => failure('internal_error', 500),
    });
    await client.call('adminListPatterns', { query: {} }).catch(() => undefined);
    await settle();
    expect(replace).not.toHaveBeenCalled();
    expect(useAdminSessionStore().isSignedIn).toBe(true);
  });

  it('passes successful answers through untouched', async () => {
    const { client } = await signedInSetup({ adminListPatterns: () => ok(emptyPage) });
    await expect(client.call('adminListPatterns', { query: {} })).resolves.toMatchObject({
      total: 0,
    });
  });

  it('also covers raw (non-JSON) operations', async () => {
    const { h, client } = await signedInSetup({ getMedia: () => failure('unauthenticated', 401) });
    await client
      .callRaw('getMedia', { params: { id: '0198f0a0-0000-7000-8000-000000000001' } })
      .catch(() => undefined);
    await settle();
    expect(h.router.currentRoute.value.path).toBe('/login');
  });

  it('shows a translated "session expired" notice on the login page', async () => {
    const h = createHarness();
    await h.router.push('/login?expired=1&redirect=/patterns');
    const wrapper = mount(LoginPage, { global: { plugins: h.plugins as never[] } });
    await flushPromises();
    expect(wrapper.find('[data-testid="session-expired"]').text()).toBe(
      'Your session has expired. Sign in again to continue.',
    );
    wrapper.unmount();

    const plain = createHarness();
    await plain.router.push('/login');
    const second = mount(LoginPage, { global: { plugins: plain.plugins as never[] } });
    expect(second.find('[data-testid="session-expired"]').exists()).toBe(false);
  });
});
