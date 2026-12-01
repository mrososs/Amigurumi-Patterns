import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import {
  errorBody,
  fakeTokens,
  fakeUser,
  mountWithApp,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import ForgotPasswordPage from './ForgotPasswordPage.vue';
import LoginPage from './LoginPage.vue';
import RegisterPage from './RegisterPage.vue';
import ResetPasswordPage from './ResetPasswordPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

type Mounted = Awaited<ReturnType<typeof mountWithApp>>['wrapper'];
async function fillLogin(wrapper: Mounted) {
  const inputs = wrapper.findAll('input');
  await inputs[0]?.setValue('demo@amigurumi.test');
  await inputs[1]?.setValue('demo-password-1');
}

describe('sign-in: every answer the API can give', () => {
  it.each([
    [
      '401',
      () => reply(401, errorBody('unauthenticated')),
      'The email or password is not correct.',
    ],
    [
      '403 (suspended)',
      () => reply(403, errorBody('forbidden')),
      'This account is suspended. Please contact support.',
    ],
    [
      '429',
      () => reply(429, errorBody('rate_limited')),
      'Too many attempts. Please wait a moment.',
    ],
    ['503', () => reply(503, errorBody('unavailable')), 'The service is temporarily unavailable.'],
  ])(
    '%s shows its own message and keeps the reader signed out',
    async (_status, answer, message) => {
      const { wrapper } = await mountWithApp(LoginPage, { transport: () => answer(), routes });
      await fillLogin(wrapper);
      await wrapper.find('form').trigger('submit');
      await settle();
      expect(wrapper.get('[role="alert"]').text()).toBe(message);
      expect(useSessionStore().isSignedIn).toBe(false);
    },
  );

  it('puts the server’s field errors (issueFor) on the right field, in our own words', async () => {
    const answer = reply(
      400,
      errorBody('validation_failed', [{ path: 'email', message: 'Invalid email' }]),
    );
    const { wrapper } = await mountWithApp(LoginPage, { transport: () => answer, routes });
    await fillLogin(wrapper);
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(wrapper.findAll('[role="alert"]').map((node) => node.text())).toEqual([
      'Enter a valid email address.',
    ]);
  });

  it('sends one request when Sign in is pressed twice at once, and disables the button meanwhile', async () => {
    let release: () => void = () => undefined;
    const slow: Transport = (request) =>
      request.operationId === 'login'
        ? new Promise((resolve) => {
            release = () => {
              resolve({ status: 200, body: { user: fakeUser, tokens: fakeTokens } });
            };
          })
        : reply(503, errorBody('unavailable'));
    const { wrapper, harness } = await mountWithApp(LoginPage, { transport: slow, routes });
    await fillLogin(wrapper);
    const form = wrapper.get('form');
    await form.trigger('submit');
    await form.trigger('submit');
    expect(wrapper.get('button[type="submit"]').attributes('disabled')).toBeDefined();
    release();
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'login')).toHaveLength(1);
  });
});

describe('the other account screens', () => {
  it('sign-up: 409 means the email exists, 429 is rate limited, and a double submit sends one request', async () => {
    let release: () => void = () => undefined;
    let answer = () => reply(409, errorBody('conflict'));
    const transport: Transport = (request) => {
      if (request.operationId !== 'register') return reply(503, errorBody('unavailable'));
      return new Promise((resolve) => {
        release = () => {
          void answer().then(resolve);
        };
      });
    };
    const { wrapper, harness } = await mountWithApp(RegisterPage, { transport, routes });
    const fields = wrapper.findAll(
      'input[type="text"], input[type="email"], input[type="password"]',
    );
    await fields[0]?.setValue('Mariam');
    await fields[1]?.setValue('mariam@example.com');
    await fields[2]?.setValue('a-long-enough-password');
    await wrapper.get('input[type="checkbox"]').setValue(true);
    const form = wrapper.get('form');
    await form.trigger('submit');
    await form.trigger('submit');
    release();
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'register')).toHaveLength(1);
    expect(wrapper.text()).toContain('An account with this email already exists.');

    answer = () => reply(429, errorBody('rate_limited'));
    await form.trigger('submit');
    release();
    await settle();
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'Too many attempts. Please wait a moment.',
    );
  });

  it('forgot password: shows the field error from the API and the rate limit message', async () => {
    const withIssue = reply(
      400,
      errorBody('validation_failed', [{ path: 'email', message: 'bad' }]),
    );
    const first = await mountWithApp(ForgotPasswordPage, { transport: () => withIssue, routes });
    await first.wrapper.find('input').setValue('someone@example.com');
    await first.wrapper.find('form').trigger('submit');
    await settle();
    expect(first.wrapper.text()).toContain('Enter a valid email address.');

    const limited = await mountWithApp(ForgotPasswordPage, {
      transport: () => reply(429, errorBody('rate_limited')),
      routes,
    });
    await limited.wrapper.find('input').setValue('someone@example.com');
    await limited.wrapper.find('form').trigger('submit');
    await settle();
    expect(limited.wrapper.get('[role="alert"]').text()).toBe(
      'Too many attempts. Please wait a moment.',
    );
  });

  it('reset password: a double submit sends one request', async () => {
    let release: () => void = () => undefined;
    const transport: Transport = () =>
      new Promise((resolve) => {
        release = () => {
          resolve({ status: 200, body: { ok: true } });
        };
      });
    const { wrapper, harness } = await mountWithApp(ResetPasswordPage, {
      transport,
      routes,
      initialRoute: '/auth/reset?token=a-reset-token-from-the-email-0001',
    });
    const [password, confirm] = wrapper.findAll('input');
    await password?.setValue('a-brand-new-password');
    await confirm?.setValue('a-brand-new-password');
    const form = wrapper.get('form');
    await form.trigger('submit');
    await form.trigger('submit');
    release();
    await settle();
    expect(harness.calls.filter((call) => call.operationId === 'resetPassword')).toHaveLength(1);
  });
});
