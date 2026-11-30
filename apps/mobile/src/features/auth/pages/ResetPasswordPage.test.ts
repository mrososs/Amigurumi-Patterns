import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import { MOCK_CREDENTIALS } from '@amigurumi/api-client/mock';
import {
  errorBody,
  mountWithApp,
  presentedToasts,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import { PROTOTYPE_RESET_TOKEN } from '../composables/useForgotForm.ts';
import ForgotPasswordPage from './ForgotPasswordPage.vue';
import ResetPasswordPage from './ResetPasswordPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];
const TOKEN = 'mock-reset-token-for-the-demo-reader-0001';

const accepting: Transport = (request) =>
  request.operationId === 'resetPassword' || request.operationId === 'forgotPassword'
    ? reply(200, { ok: true })
    : reply(503, errorBody('unavailable'));

describe('ResetPasswordPage', () => {
  it('asks for a new link when it was opened without a token', async () => {
    const { wrapper } = await mountWithApp(ResetPasswordPage, {
      transport: accepting,
      routes,
      initialRoute: '/auth/reset',
    });
    expect(wrapper.find('[data-testid="reset-missing-token"]').exists()).toBe(true);
    expect(wrapper.find('form').exists()).toBe(false);
  });

  it('rejects a short password and a mismatched confirmation before any request', async () => {
    const { wrapper, harness } = await mountWithApp(ResetPasswordPage, {
      transport: accepting,
      routes,
      initialRoute: `/auth/reset?token=${TOKEN}`,
    });
    const [password, confirm] = wrapper.findAll('input');
    await password?.setValue('short');
    await confirm?.setValue('different');
    await wrapper.find('form').trigger('submit');
    await settle();

    const alerts = wrapper.findAll('[role="alert"]').map((node) => node.text());
    expect(alerts).toContain('Use at least 10 characters.');
    expect(alerts).toContain('The two passwords do not match.');
    expect(harness.calls).toHaveLength(0);
  });

  it('shows a strength meter and a "match" hint while typing', async () => {
    const { wrapper } = await mountWithApp(ResetPasswordPage, {
      transport: accepting,
      routes,
      initialRoute: `/auth/reset?token=${TOKEN}`,
    });
    const [password, confirm] = wrapper.findAll('input');
    await password?.setValue('correct-Horse-battery-9');
    await confirm?.setValue('correct-Horse-battery-9');
    expect(wrapper.find('[role="meter"]').attributes('aria-valuenow')).toBe('4');
    expect(wrapper.text()).toContain('Passwords match');
  });

  it('sends the token from the link with the new password, then returns to sign-in', async () => {
    const { wrapper, harness } = await mountWithApp(ResetPasswordPage, {
      transport: accepting,
      routes,
      initialRoute: `/auth/reset?token=${TOKEN}`,
    });
    const [password, confirm] = wrapper.findAll('input');
    await password?.setValue('a-brand-new-password');
    await confirm?.setValue('a-brand-new-password');
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(harness.calls[0]?.operationId).toBe('resetPassword');
    expect(harness.calls[0]?.body).toEqual({ token: TOKEN, password: 'a-brand-new-password' });
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
    expect(presentedToasts.at(-1)?.message).toBe('Your password was changed. Please sign in.');
  });

  it('says so when the link is no longer valid', async () => {
    const expired: Transport = () => reply(400, errorBody('validation_failed'));
    const { wrapper } = await mountWithApp(ResetPasswordPage, {
      transport: expired,
      routes,
      initialRoute: `/auth/reset?token=${TOKEN}`,
    });
    const [password, confirm] = wrapper.findAll('input');
    await password?.setValue('a-brand-new-password');
    await confirm?.setValue('a-brand-new-password');
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(wrapper.find('[role="alert"]').text()).toBe(
      'This reset link is no longer valid. Request a new one.',
    );
  });
});

describe('ForgotPasswordPage', () => {
  it('confirms without revealing whether the account exists, and links to the prototype reset', async () => {
    const { wrapper, harness } = await mountWithApp(ForgotPasswordPage, {
      transport: accepting,
      routes,
    });
    await wrapper.find('input').setValue('someone@example.com');
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(harness.calls[0]?.operationId).toBe('forgotPassword');
    expect(wrapper.find('[data-testid="forgot-sent"]').text()).toContain('Check your inbox');
    expect(wrapper.text()).toContain('Prototype');

    const open = wrapper.findAll('button').find((b) => b.text() === 'Open the reset screen');
    await open?.trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/auth/reset');
    expect(harness.router.currentRoute.value.query.token).toBe(PROTOTYPE_RESET_TOKEN);
  });

  it('uses the token the mock API actually accepts', () => {
    expect(PROTOTYPE_RESET_TOKEN).toBe(MOCK_CREDENTIALS.resetToken);
  });
});
