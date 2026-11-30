import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { watch } from 'vue';
import { flushPromises } from '@vue/test-utils';
import type { AdminRole } from '@amigurumi/contracts';
import { createHarness, ok, setViewport, settle } from '../testing/harness.ts';
import { useAdminPreferencesStore } from '../../stores/preferences.ts';
import { useAdminSessionStore } from '../../stores/session.ts';
import AdminLayout from './AdminLayout.vue';

function mountLayout(role: AdminRole, locale: 'ar' | 'en' = 'en') {
  const h = createHarness({ role, locale, handlers: { adminLogout: () => ok({ ok: true }) } });
  const preferences = useAdminPreferencesStore();
  preferences.setLocale(locale);
  preferences.bindDocument();
  watch(
    () => preferences.locale,
    (next) => {
      h.i18n.global.locale.value = next;
    },
  );
  const wrapper = h.mountPage(AdminLayout);
  return { h, wrapper, preferences };
}

describe('AdminLayout', () => {
  beforeEach(() => {
    setViewport(true);
    localStorage.clear();
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('switches language and direction for the whole dashboard', async () => {
    const { wrapper } = mountLayout('owner', 'ar');
    await settle();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(wrapper.find('nav').text()).toContain('نظرة عامة');

    await wrapper.find('.lang-btn').trigger('click');
    await settle();
    expect(document.documentElement.dir).toBe('ltr');
    expect(document.documentElement.lang).toBe('en');
    expect(wrapper.find('nav').text()).toContain('Overview');
    // The button now offers the other language.
    expect(wrapper.find('.lang-btn').text()).toContain('العربية');
  });

  it.each([
    ['owner', true],
    ['analyst', true],
    ['editor', false],
  ] as const)('shows Analytics in the navigation for %s: %s', async (role, visible) => {
    const { wrapper } = mountLayout(role);
    await settle();
    const links = wrapper.findAll('nav a').map((a) => a.attributes('href'));
    expect(links.includes('/analytics')).toBe(visible);
    expect(links).toContain('/patterns');
  });

  it('shows the signed-in admin with a role badge in the user menu', async () => {
    const { wrapper } = mountLayout('editor');
    await wrapper.find('.umenu__trigger').trigger('click');
    expect(wrapper.find('.umenu__trigger').text()).toContain('Test editor');
    expect(wrapper.find('[role="menu"]').text()).toContain('editor@amigurumi.test');
    expect(wrapper.find('[role="menu"] .ag-badge').text()).toBe('Editor');
  });

  it('signs out through the API, clears the session and returns to the login page', async () => {
    const { h, wrapper } = mountLayout('owner');
    await wrapper.find('.umenu__trigger').trigger('click');
    const signOut = wrapper.findAll('[role="menuitem"]').find((i) => i.text().includes('Sign out'));
    await signOut?.trigger('click');
    await flushPromises();
    await settle();
    expect(h.calls.map((c) => c.operationId)).toContain('adminLogout');
    expect(useAdminSessionStore().isSignedIn).toBe(false);
    expect(h.router.currentRoute.value.path).toBe('/login');
  });

  it('closes the user menu with Escape', async () => {
    const { wrapper } = mountLayout('owner');
    await wrapper.find('.umenu__trigger').trigger('click');
    expect(wrapper.find('[role="menu"]').exists()).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(wrapper.find('[role="menu"]').exists()).toBe(false);
  });

  it('labels the prototype build in mock mode', () => {
    const { wrapper } = mountLayout('owner');
    expect(wrapper.text()).toContain('Data on this dashboard is simulated.');
  });

  it('opens the navigation as a modal drawer on narrow screens and closes it with Escape', async () => {
    setViewport(false);
    const { wrapper } = mountLayout('owner');
    await settle();
    expect(wrapper.find('.sidebar').classes()).not.toContain('is-open');
    await wrapper.find('.topbar__menu').trigger('click');
    await settle();
    expect(wrapper.find('.sidebar').classes()).toContain('is-open');
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await settle();
    expect(wrapper.find('.sidebar').classes()).not.toContain('is-open');
  });
});
