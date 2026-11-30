import { ref, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  DEFAULT_LOCALE,
  LOCALES,
  applyDocumentLocale,
  type LocaleCode,
} from '@amigurumi/localization';

const KEY = 'amg-admin:locale';

function loadLocale(): LocaleCode {
  try {
    const value = localStorage.getItem(KEY);
    return value && (LOCALES as readonly string[]).includes(value)
      ? (value as LocaleCode)
      : DEFAULT_LOCALE;
  } catch {
    return DEFAULT_LOCALE;
  }
}

/** Interface language of the dashboard. The only thing persisted (non-sensitive). */
export const useAdminPreferencesStore = defineStore('adminPreferences', () => {
  const locale = ref<LocaleCode>(loadLocale());

  function setLocale(next: LocaleCode) {
    locale.value = next;
  }

  function bindDocument(doc: Document = document) {
    watch(
      locale,
      (value) => {
        applyDocumentLocale(value, doc);
        try {
          localStorage.setItem(KEY, value);
        } catch {
          // unavailable storage: language still switches for this session
        }
      },
      { immediate: true },
    );
  }

  return { locale, setLocale, bindDocument };
});
