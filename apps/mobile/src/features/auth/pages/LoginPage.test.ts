import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import type { Transport } from '@amigurumi/api-client';
import { useSessionStore } from '../../../stores/session.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import {
  errorBody,
  fakeTokens,
  fakeUser,
  mountWithApp,
  reply,
  settle,
} from '../../../shared/components/testing.ts';
import LoginPage from './LoginPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [
  { path: '/auth/login', component: Blank },
  { path: '/tabs/home', component: Blank },
  { path: '/tabs/library', component: Blank },
  { path: '/:rest(.*)*', component: Blank },
];

/** Accepts the demo account only, like the mock API does. */
const transport: Transport = (request) => {
  if (request.operationId === 'login') {
    const body = request.body as { email: string; password: string };
    if (body.email === 'demo@amigurumi.test' && body.password === 'demo-password-1') {
      return reply(200, { user: fakeUser, tokens: fakeTokens });
    }
    return reply(401, errorBody('unauthenticated'));
  }
  return reply(503, errorBody('unavailable'));
};

async function fill(
  wrapper: Awaited<ReturnType<typeof mountWithApp>>['wrapper'],
  email: string,
  password: string,
) {
  const inputs = wrapper.findAll('input');
  await inputs[0]?.setValue(email);
  await inputs[1]?.setValue(password);
}

describe('LoginPage', () => {
  it('shows inline errors and sends nothing when the form is empty', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, { transport, routes });
    await wrapper.find('form').trigger('submit');
    await settle();

    const alerts = wrapper.findAll('[role="alert"]').map((node) => node.text());
    expect(alerts).toEqual(['Enter your email.', 'Enter your password.']);
    expect(wrapper.find('input').attributes('aria-invalid')).toBe('true');
    expect(harness.calls).toHaveLength(0);
  });

  it('rejects a malformed email on the device, before any request', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, { transport, routes });
    await fill(wrapper, 'not-an-email', 'whatever');
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(wrapper.text()).toContain('Enter a valid email address.');
    expect(harness.calls).toHaveLength(0);
  });

  it('signs in, stores the user in the session, marks onboarding seen and honours ?redirect', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, {
      transport,
      routes,
      initialRoute: '/auth/login?redirect=%2Ftabs%2Flibrary',
    });
    await fill(wrapper, ' demo@amigurumi.test ', 'demo-password-1');
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(harness.calls.map((call) => call.operationId)).toEqual(['login']);
    expect(harness.calls[0]?.body).toMatchObject({ email: 'demo@amigurumi.test' });
    expect(useSessionStore().user?.displayName).toBe('Demo Reader');
    expect(usePreferencesStore().onboardingSeen).toBe(true);
    expect(harness.router.currentRoute.value.fullPath).toBe('/tabs/library');
    // tokens are kept by the API client (memory), not by the page
    expect(harness.client.tokens.get()?.accessToken).toBe(fakeTokens.accessToken);
  });

  it('goes to the home tab when there is no redirect, and ignores a redirect that leaves the app', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, {
      transport,
      routes,
      initialRoute: '/auth/login?redirect=https%3A%2F%2Fevil.example',
    });
    await fill(wrapper, 'demo@amigurumi.test', 'demo-password-1');
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(harness.router.currentRoute.value.fullPath).toBe('/tabs/home');
  });

  it('explains wrong credentials in the reader language without leaving the screen', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, {
      transport,
      routes,
      initialRoute: '/auth/login',
      locale: 'ar',
    });
    await fill(wrapper, 'demo@amigurumi.test', 'wrong-password-1');
    await wrapper.find('form').trigger('submit');
    await settle();

    expect(wrapper.find('[role="alert"]').text()).toBe(
      'البريد الإلكتروني أو كلمة المرور غير صحيحة.',
    );
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
    expect(useSessionStore().isSignedIn).toBe(false);
  });

  it('maps a network failure to the translated error, not to server text', async () => {
    const failing: Transport = () => reply(503, errorBody('unavailable'));
    const { wrapper } = await mountWithApp(LoginPage, { transport: failing, routes });
    await fill(wrapper, 'demo@amigurumi.test', 'demo-password-1');
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(wrapper.find('[role="alert"]').text()).toBe('The service is temporarily unavailable.');
  });

  it('lets a guest in without an account', async () => {
    const { wrapper, harness } = await mountWithApp(LoginPage, { transport, routes });
    await wrapper.find('[data-testid="guest"]').trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/tabs/home');
    expect(usePreferencesStore().onboardingSeen).toBe(true);
    expect(harness.calls).toHaveLength(0);
  });
});
