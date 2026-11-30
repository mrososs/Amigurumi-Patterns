import { afterEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@amigurumi/api-client';
import { flushPromises } from '@vue/test-utils';
import {
  adminFixture,
  createHarness,
  failure,
  ok,
  settle,
  storageDump,
} from '../../shared/testing/harness.ts';
import { useAdminSessionStore } from '../../stores/session.ts';
import { retryAfterSeconds, safeRedirect } from './composables/useAdminLogin.ts';
import LoginPage from './pages/LoginPage.vue';

const session = {
  id: '0198f0a0-0000-7000-8000-00000000b001',
  kind: 'admin',
  deviceLabel: null,
  createdAt: '2026-01-01T00:00:00.000Z',
  lastUsedAt: '2026-01-01T00:00:00.000Z',
  expiresAt: '2026-01-02T00:00:00.000Z',
  current: true,
};

async function fillAndSubmit(
  wrapper: ReturnType<ReturnType<typeof createHarness>['mountPage']>,
  email: string,
  password: string,
) {
  await wrapper.find('input[name="email"]').setValue(email);
  await wrapper.find('input[name="password"]').setValue(password);
  await wrapper.find('form').trigger('submit');
  await flushPromises();
  await settle();
}

describe('safeRedirect', () => {
  it('accepts same-origin paths and rejects everything else', () => {
    expect(safeRedirect('/patterns?page=2')).toBe('/patterns?page=2');
    expect(safeRedirect('//evil.test/x')).toBe('/overview');
    expect(safeRedirect('https://evil.test')).toBe('/overview');
    expect(safeRedirect('/login')).toBe('/overview');
    expect(safeRedirect(undefined)).toBe('/overview');
    expect(safeRedirect(['/a'])).toBe('/overview');
  });
});

describe('LoginPage', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('validates the form with the contract schema before calling the API', async () => {
    const h = createHarness({ handlers: {} });
    const wrapper = h.mountPage(LoginPage);
    await fillAndSubmit(wrapper, 'not-an-email', '');
    expect(h.calls).toHaveLength(0);
    const errors = wrapper.findAll('[role="alert"]').map((e) => e.text());
    expect(errors).toEqual(
      expect.arrayContaining(['Enter a valid email address.', 'Enter your password.']),
    );
  });

  it('signs in, stores the admin in the session and goes to the dashboard', async () => {
    const h = createHarness({
      handlers: { adminLogin: () => ok({ admin: adminFixture('owner'), session }) },
    });
    await h.router.push('/login?redirect=/patterns');
    const wrapper = h.mountPage(LoginPage);
    await fillAndSubmit(wrapper, 'owner@amigurumi.test', 'admin-password-1');

    expect(h.calls.map((c) => c.operationId)).toEqual(['adminLogin']);
    expect(h.calls[0]?.body).toEqual({
      email: 'owner@amigurumi.test',
      password: 'admin-password-1',
    });
    expect(useAdminSessionStore().role).toBe('owner');
    expect(h.router.currentRoute.value.path).toBe('/patterns');
  });

  it.each([
    ['wrong credentials', failure('unauthenticated', 401), 'The email or password is not correct.'],
    [
      'too many attempts',
      failure('rate_limited', 429),
      'Too many attempts. Wait a few minutes and try again.',
    ],
    [
      'server problem',
      failure('internal_error', 500),
      'The server had a problem. Try again in a moment.',
    ],
  ])('shows a translated message for %s and stays signed out', async (_name, response, message) => {
    const h = createHarness({ handlers: { adminLogin: () => response } });
    const wrapper = h.mountPage(LoginPage);
    await fillAndSubmit(wrapper, 'owner@amigurumi.test', 'wrong-password');

    expect(wrapper.find('.login__alert').text()).toBe(message);
    expect(useAdminSessionStore().isSignedIn).toBe(false);
    // The password is cleared after a failure so it is not left on screen.
    expect((wrapper.find('input[name="password"]').element as HTMLInputElement).value).toBe('');
  });

  it('shows the prototype credentials only as a labelled hint in mock mode', async () => {
    const h = createHarness();
    const wrapper = h.mountPage(LoginPage);
    // The mock entry is imported lazily, so give it time to load.
    await vi.waitFor(
      () => {
        expect(wrapper.find('aside').exists()).toBe(true);
      },
      { timeout: 5000 },
    );
    const hint = wrapper.find('aside');
    expect(hint.text()).toContain('Prototype sign-in');
    expect(hint.text()).toContain('owner@amigurumi.test');

    await hint.find('button').trigger('click');
    expect((wrapper.find('input[name="email"]').element as HTMLInputElement).value).toBe(
      'owner@amigurumi.test',
    );
  });

  it('renders in Arabic with the same form', () => {
    const h = createHarness({ locale: 'ar' });
    const wrapper = h.mountPage(LoginPage);
    expect(wrapper.find('h1').text()).toBe('دخول الناشرة');
  });
});

describe('LoginPage: distinct errors and no stored credentials', () => {
  afterEach(() => {
    document.body.innerHTML = '';
    localStorage.clear();
    sessionStorage.clear();
  });

  async function attempt(handler: () => ReturnType<typeof failure>) {
    const h = createHarness({ handlers: { adminLogin: handler } });
    const wrapper = h.mountPage(LoginPage);
    await fillAndSubmit(wrapper, 'owner@example.test', 'Super-Secret-Pass-9');
    return wrapper.find('.login__alert').text();
  }

  it('tells a refused origin / CSRF check (403) apart from wrong credentials', async () => {
    expect(await attempt(() => failure('forbidden', 403))).toContain('refused this sign-in');
    expect(await attempt(() => failure('unauthenticated', 401))).toBe(
      'The email or password is not correct.',
    );
  });

  it('reports server trouble (5xx and unavailable) as a server problem', async () => {
    expect(await attempt(() => failure('internal_error', 500))).toBe(
      'The server had a problem. Try again in a moment.',
    );
    expect(await attempt(() => failure('unavailable', 503))).toBe(
      'The server had a problem. Try again in a moment.',
    );
  });

  it('reports a lost connection', async () => {
    const message = await attempt(() => {
      throw new ApiClientError({ code: 'network', status: 0 });
    });
    expect(message).toBe('Could not reach the server. Check your connection.');
  });

  it('reads the wait from a Retry-After value when the client reports one', () => {
    expect(retryAfterSeconds({ retryAfterSeconds: 120 })).toBe(120);
    expect(retryAfterSeconds({ retryAfterSeconds: 7.2 })).toBe(8);
    expect(retryAfterSeconds({ retryAfterSeconds: 0 })).toBeNull();
    expect(retryAfterSeconds(new Error('x'))).toBeNull();
    expect(retryAfterSeconds(null)).toBeNull();
  });

  it('keeps no credentials or session in browser storage after a successful sign-in', async () => {
    const h = createHarness({
      handlers: { adminLogin: () => ok({ admin: adminFixture('owner'), session }) },
    });
    const wrapper = h.mountPage(LoginPage);
    await fillAndSubmit(wrapper, 'owner@example.test', 'Super-Secret-Pass-9');
    expect(useAdminSessionStore().isSignedIn).toBe(true);
    const everything = storageDump();
    expect(everything).not.toContain('Super-Secret-Pass-9');
    expect(everything).not.toContain('owner@example.test');
    expect(everything).not.toContain(session.id);
  });
});
