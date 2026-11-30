import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { ApiClientError, type Transport } from '@amigurumi/api-client';
import NotificationsPage from '../../features/notifications/pages/NotificationsPage.vue';
import ProfilePage from '../../features/profile/pages/ProfilePage.vue';
import ErrorState from './ErrorState.vue';
import { errorBody, mountWithApp, reply, settle } from './testing.ts';

vi.mock('@ionic/vue', async (original) =>
  (await import('./testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [{ path: '/:rest(.*)*', component: Blank }];
const transport: Transport = () => reply(401, errorBody('unauthenticated'));

describe('screens that need an account, when nobody is signed in', () => {
  it('notifications: shows a sign-in prompt (not a blank page) and asks the API for nothing', async () => {
    const { wrapper, harness } = await mountWithApp(NotificationsPage, {
      transport,
      routes,
      initialRoute: '/notifications',
    });
    await settle();
    expect(wrapper.find('[data-testid="sign-in-prompt"]').exists()).toBe(true);
    expect(harness.calls).toHaveLength(0);

    await wrapper.get('[data-testid="sign-in-prompt-login"]').trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/auth/login');
    expect(harness.router.currentRoute.value.query.redirect).toBe('/notifications');
  });

  it('profile: shows the same prompt, in Arabic too', async () => {
    const { wrapper, harness } = await mountWithApp(ProfilePage, {
      transport,
      routes,
      initialRoute: '/tabs/profile',
      locale: 'ar',
    });
    await settle();
    expect(wrapper.get('[data-testid="sign-in-prompt"]').text()).toContain('تسجيل الدخول');
    expect(harness.calls).toHaveLength(0);
  });
});

describe('ErrorState', () => {
  it('translates the API error code and offers Retry', async () => {
    const { wrapper } = await mountWithApp(ErrorState, {
      transport,
      props: { error: new ApiClientError({ code: 'rate_limited', status: 429 }) },
    });
    expect(wrapper.text()).toContain('Too many attempts. Please wait a moment.');
    await wrapper.get('button').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('treats a timeout / lost connection (code network) as being offline', async () => {
    const { wrapper } = await mountWithApp(ErrorState, {
      transport,
      locale: 'ar',
      props: { error: new ApiClientError({ code: 'network', status: 0 }) },
    });
    expect(wrapper.text()).toContain('أنتِ غير متصلة بالإنترنت');
    expect(wrapper.text()).toContain('تعذّر الاتصال بالخادم.');
  });
});
