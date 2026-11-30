import { describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { errorBody, mountWithApp, reply, settle } from '../../../shared/components/testing.ts';
import OnboardingPage from './OnboardingPage.vue';

vi.mock('@ionic/vue', async (original) =>
  (await import('../../../shared/components/testing.ts')).withIonicMocks(await original()),
);

const Blank = defineComponent({ render: () => h('div') });
const routes = [
  { path: '/onboarding/:step(1|2|3)', component: Blank },
  { path: '/:rest(.*)*', component: Blank },
];
const transport = () => reply(503, errorBody('unavailable'));

describe('OnboardingPage', () => {
  it('walks through the three steps with Next', async () => {
    const { wrapper, harness } = await mountWithApp(OnboardingPage, {
      transport,
      routes,
      initialRoute: '/onboarding/1',
    });
    expect(wrapper.find('h1').text()).toBe('Discover patterns worth making');
    expect(wrapper.find('[data-testid="onboarding-skip"]').exists()).toBe(true);

    await wrapper.find('[data-testid="onboarding-next"]').trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/onboarding/2');
    expect(wrapper.find('h1').text()).toBe('Read it, or let it read to you');
    // leaving through Next does not mark onboarding as seen: only finishing or skipping does
    expect(usePreferencesStore().onboardingSeen).toBe(false);
  });

  it('Skip marks onboarding as seen and opens the home tab', async () => {
    const { wrapper, harness } = await mountWithApp(OnboardingPage, {
      transport,
      routes,
      initialRoute: '/onboarding/1',
    });
    expect(usePreferencesStore().onboardingSeen).toBe(false);

    await wrapper.find('[data-testid="onboarding-skip"]').trigger('click');
    await settle();

    expect(usePreferencesStore().onboardingSeen).toBe(true);
    expect(harness.router.currentRoute.value.path).toBe('/tabs/home');
  });

  it('offers account actions on the last step instead of Skip', async () => {
    const { wrapper, harness } = await mountWithApp(OnboardingPage, {
      transport,
      routes,
      initialRoute: '/onboarding/3',
    });
    expect(wrapper.find('[data-testid="onboarding-skip"]').exists()).toBe(false);

    await wrapper.find('[data-testid="onboarding-register"]').trigger('click');
    await settle();
    expect(harness.router.currentRoute.value.path).toBe('/auth/register');
    expect(usePreferencesStore().onboardingSeen).toBe(true);
  });

  it('switches language from the first screen', async () => {
    const { wrapper } = await mountWithApp(OnboardingPage, {
      transport,
      routes,
      initialRoute: '/onboarding/1',
      locale: 'ar',
    });
    usePreferencesStore().setLocale('ar');
    await wrapper.find('[data-testid="onboarding-language"]').trigger('click');
    expect(usePreferencesStore().locale).toBe('en');
  });
});
