import { beforeEach, describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { nextTick } from 'vue';
import { createAppI18n } from '@amigurumi/localization';
import { usePreferencesStore } from '../../stores/preferences.ts';

describe('switching the app language', () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    document.documentElement.removeAttribute('lang');
    document.documentElement.removeAttribute('dir');
  });

  it('updates lang and dir on <html> and keeps the choice for the next launch', async () => {
    const preferences = usePreferencesStore();
    preferences.bindDocument();
    await nextTick();
    // Arabic is the default language: right-to-left
    expect(document.documentElement.lang).toBe('ar');
    expect(document.documentElement.dir).toBe('rtl');

    preferences.setLocale('en');
    await nextTick();
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');

    // a new store reads the saved choice
    setActivePinia(createPinia());
    expect(usePreferencesStore().locale).toBe('en');
  });

  it('translates the screens that follow the preference', () => {
    const i18n = createAppI18n('ar');
    expect(i18n.global.t('profile.settings.title')).toBe('الإعدادات');
    i18n.global.locale.value = 'en';
    expect(i18n.global.t('profile.settings.title')).toBe('Settings');
  });
});
