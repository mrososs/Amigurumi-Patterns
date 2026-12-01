import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { ApiClientError, type Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeUser,
  mountWithApp,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import { VERIFY_REDIRECT_MS } from '../composables/useVerifyEmail.ts';
import VerifyEmailPage from './VerifyEmailPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];
const TOKEN = 'verification-token-from-the-email-0001';
const link = `/auth/verify-email?token=${TOKEN}`;
const VERIFIED_AT = '2026-12-01T10:00:00.000Z';

afterEach(() => {
  vi.useRealTimers();
});

function backend(verify: () => ReturnType<typeof reply>): Transport {
  return (request) => {
    if (request.operationId === 'verifyEmail') return verify();
    if (request.operationId === 'getMe') {
      return reply(200, { ...fakeUser, emailVerifiedAt: VERIFIED_AT });
    }
    return reply(503, errorBody('unavailable'));
  };
}

describe('VerifyEmailPage', () => {
  it('sends the token from the link and shows the success state', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      initialRoute: link,
    });
    await settle();

    expect(harness.calls[0]?.operationId).toBe('verifyEmail');
    expect(harness.calls[0]?.body).toEqual({ token: TOKEN });
    expect(wrapper.find('[data-testid="verify-success"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('Email confirmed');
    // a guest has no profile to refresh
    expect(harness.calls.map((call) => call.operationId)).toEqual(['verifyEmail']);
  });

  it('re-reads the signed-in reader (getMe) and moves on to the profile by itself', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] });
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      initialRoute: link,
      signedIn: { emailVerifiedAt: null },
    });
    await vi.advanceTimersByTimeAsync(10);

    expect(harness.calls.map((call) => call.operationId)).toEqual(['verifyEmail', 'getMe']);
    expect(useSessionStore().user?.emailVerifiedAt).toBe(VERIFIED_AT);
    expect(wrapper.text()).toContain('Go to my profile');
    expect(harness.router.currentRoute.value.path).toBe('/auth/verify-email');

    await vi.advanceTimersByTimeAsync(VERIFY_REDIRECT_MS + 10);
    expect(harness.router.currentRoute.value.path).toBe('/tabs/profile');
  });

  it('sends a guest to the home tab with the button', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      initialRoute: link,
    });
    await settle();
    await wrapper.get('[data-testid="verify-continue"]').trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/tabs/home');
  });

  it('explains an invalid or expired link (400) and does not offer a pointless retry', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(400, errorBody('validation_failed'))),
      routes,
      initialRoute: link,
      locale: 'ar',
    });
    await settle();
    expect(wrapper.find('[data-testid="verify-invalid"]').exists()).toBe(true);
    expect(wrapper.text()).toContain('هذا الرابط غير صالح');
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false);
    expect(harness.calls).toHaveLength(1);
  });

  it('says so when the link has no token, without calling the API', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      initialRoute: '/auth/verify-email',
    });
    await settle();
    expect(wrapper.find('[data-testid="verify-missing"]').exists()).toBe(true);
    expect(harness.calls).toHaveLength(0);
  });

  it('treats a malformed (too short) token as invalid before any request', async () => {
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(200, { ok: true })),
      routes,
      initialRoute: '/auth/verify-email?token=abc',
    });
    await settle();
    expect(wrapper.find('[data-testid="verify-invalid"]').exists()).toBe(true);
    expect(harness.calls).toHaveLength(0);
  });

  it('shows a network error with Retry, and a retry can succeed', async () => {
    let attempt = 0;
    const flaky: Transport = (request) => {
      if (request.operationId === 'verifyEmail') {
        attempt += 1;
        if (attempt === 1)
          return Promise.reject(new ApiClientError({ code: 'network', status: 0 }));
        return reply(200, { ok: true });
      }
      return reply(503, errorBody('unavailable'));
    };
    const { wrapper, harness } = await mountWithApp(VerifyEmailPage, {
      transport: flaky,
      routes,
      initialRoute: link,
    });
    await settle();
    expect(wrapper.get('[data-testid="error-state"]').text()).toContain(
      'Could not reach the server.',
    );

    const retry = wrapper.findAll('button').find((button) => button.text() === 'Try again');
    await retry?.trigger('click');
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'verifyEmail')).toHaveLength(2);
    expect(wrapper.find('[data-testid="verify-success"]').exists()).toBe(true);
  });

  it('shows the translated rate limit message on 429', async () => {
    const { wrapper } = await mountWithApp(VerifyEmailPage, {
      transport: backend(() => reply(429, errorBody('rate_limited'))),
      routes,
      initialRoute: link,
    });
    await settle();
    expect(wrapper.get('[data-testid="error-state"]').text()).toContain(
      'Too many attempts. Please wait a moment.',
    );
  });
});
