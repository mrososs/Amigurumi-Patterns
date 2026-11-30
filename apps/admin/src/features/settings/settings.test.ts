import { afterEach, describe, expect, it } from 'vitest';
import { watch } from 'vue';
import { settle, createHarness } from '../../shared/testing/harness.ts';
import { useAdminPreferencesStore } from '../../stores/preferences.ts';
import { PROTOTYPE_ITEMS, isSimulated } from './model.ts';
import SettingsPage from './pages/SettingsPage.vue';

afterEach(() => {
  document.body.innerHTML = '';
  localStorage.clear();
});

describe('prototype status model', () => {
  it('treats everything as simulated in mock mode', () => {
    expect(PROTOTYPE_ITEMS.every((item) => isSimulated(item, 'mock'))).toBe(true);
  });

  it('keeps ads and push simulated even against a real API, but not analytics', () => {
    expect(isSimulated('analytics', 'local')).toBe(false);
    expect(isSimulated('ads', 'staging')).toBe(true);
    expect(isSimulated('push', 'local')).toBe(true);
    expect(isSimulated('data', 'local')).toBe(false);
  });
});

describe('SettingsPage', () => {
  it('shows the signed-in admin and their role', () => {
    const h = createHarness({ role: 'editor' });
    const wrapper = h.mountPage(SettingsPage);
    expect(wrapper.text()).toContain('Test editor');
    expect(wrapper.text()).toContain('editor@amigurumi.test');
    expect(wrapper.text()).toContain('Editor');
  });

  it('lists what is simulated in the prototype', () => {
    const h = createHarness({ role: 'owner' });
    const wrapper = h.mountPage(SettingsPage);
    const panel = wrapper.find('[data-testid="prototype-status"]');
    expect(panel.text()).toContain('Prototype');
    expect(panel.findAll('li')).toHaveLength(PROTOTYPE_ITEMS.length);
    expect(panel.text()).toContain('Analytics figures are fixtures in prototype mode');
    expect(panel.text()).toContain('No ad provider is connected');
  });

  it('switches the interface language and direction from the radio group', async () => {
    const h = createHarness({ role: 'owner' });
    const preferences = useAdminPreferencesStore();
    preferences.setLocale('en');
    preferences.bindDocument();
    watch(
      () => preferences.locale,
      (next) => {
        h.i18n.global.locale.value = next;
      },
    );
    const wrapper = h.mountPage(SettingsPage);
    await settle();
    expect(document.documentElement.dir).toBe('ltr');

    const arabic = wrapper.find('input[type="radio"][value="ar"]');
    await arabic.setValue(true);
    await settle();
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toBe('ar');
    expect(wrapper.find('h1').text()).toBe('الإعدادات');
  });
});
