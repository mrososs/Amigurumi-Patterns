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
import SettingsPage from './SettingsPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];

function backend(options: { failUpdate?: boolean } = {}) {
  let prefs = { newPatterns: true, reminders: true, announcements: false };
  const transport: Transport = (request) => {
    switch (request.operationId) {
      case 'getNotificationPreferences':
        return reply(200, prefs);
      case 'updateNotificationPreferences':
        if (options.failUpdate) return reply(500, errorBody('internal_error'));
        prefs = request.body as typeof prefs;
        return reply(200, prefs);
      case 'logout':
        return reply(200, { ok: true });
      case 'deleteMe':
        return reply(200, { ok: true });
      default:
        return reply(503, errorBody('unavailable'));
    }
  };
  return transport;
}

async function signedInSettings(transport: Transport) {
  const mounted = await mountWithApp(SettingsPage, {
    transport,
    routes,
    initialRoute: '/settings',
  });
  useSessionStore().setUser(fakeUser);
  mounted.harness.client.tokens.set(fakeTokens);
  await settle();
  return mounted;
}

describe('SettingsPage', () => {
  it('clearly labels what is simulated in the prototype', async () => {
    const { wrapper } = await mountWithApp(SettingsPage, { transport: backend(), routes });
    const notice = wrapper.get('[data-testid="prototype-section"]');
    expect(notice.text()).toContain('Prototype');
    expect(notice.text()).toContain('voice reader is simulated');
    expect(notice.text()).toContain('Advertisement slots are placeholders');
  });

  it('loads the notification switches and saves a change', async () => {
    const { wrapper, harness } = await signedInSettings(backend());
    const reminders = wrapper.get('[data-testid="toggle-reminders"]');
    expect(reminders.attributes('aria-checked')).toBe('true');
    expect(wrapper.get('[data-testid="toggle-announcements"]').attributes('aria-checked')).toBe(
      'false',
    );

    await reminders.trigger('click');
    await settle();

    const update = harness.calls.find(
      (call) => call.operationId === 'updateNotificationPreferences',
    );
    expect(update?.body).toEqual({ newPatterns: true, reminders: false, announcements: false });
    expect(wrapper.get('[data-testid="toggle-reminders"]').attributes('aria-checked')).toBe(
      'false',
    );
  });

  it('puts the switch back and tells the reader when saving fails', async () => {
    const { wrapper } = await signedInSettings(backend({ failUpdate: true }));
    await wrapper.get('[data-testid="toggle-newPatterns"]').trigger('click');
    await settle();
    expect(wrapper.get('[data-testid="toggle-newPatterns"]').attributes('aria-checked')).toBe(
      'true',
    );
    expect(presentedToasts.at(-1)?.message).toBe('Could not save that change. Please try again.');
  });

  it('disables the switches for guests and invites them to sign in', async () => {
    const { wrapper } = await mountWithApp(SettingsPage, { transport: backend(), routes });
    expect(wrapper.get('[data-testid="toggle-reminders"]').attributes('disabled')).toBeDefined();
    expect(wrapper.text()).toContain('Sign in to choose which notifications you receive.');
    expect(wrapper.find('[data-testid="settings-delete"]').exists()).toBe(false);
  });

  it('signs out: revokes the refresh token, forgets the user and returns to sign-in', async () => {
    const { wrapper, harness } = await signedInSettings(backend());
    await wrapper.get('[data-testid="settings-sign-out"]').trigger('click');
    await settle();

    const logout = harness.calls.find((call) => call.operationId === 'logout');
    expect(logout?.body).toEqual({ refreshToken: fakeTokens.refreshToken });
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(harness.client.tokens.get()).toBeNull();
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
  });

  it('still signs the device out when the server cannot be reached', async () => {
    const offline: Transport = (request) =>
      request.operationId === 'logout' ? reply(503, errorBody('unavailable')) : backend()(request);
    const { wrapper, harness } = await signedInSettings(offline);
    await wrapper.get('[data-testid="settings-sign-out"]').trigger('click');
    await settle();
    expect(useSessionStore().isSignedIn).toBe(false);
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
  });
});
