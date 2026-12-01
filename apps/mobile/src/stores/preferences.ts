import { computed, ref, watch } from 'vue';
import { defineStore } from 'pinia';
import {
  DEFAULT_READING_SETTINGS,
  clampFontSize,
  resolveTheme,
  type LineSpacing,
  type ReadingSettings,
  type ThemeChoice,
  type ThemeName,
} from '@amigurumi/design-tokens';
import {
  DEFAULT_LOCALE,
  LOCALES,
  applyDocumentLocale,
  type LocaleCode,
} from '@amigurumi/localization';
import { createWebStorage, type KeyValueStorage } from '../native/storage.ts';
import { applySystemBarsTheme } from '../native/systemBars.ts';

const KEY = 'preferences.v1';

interface Persisted {
  locale: LocaleCode;
  onboardingSeen: boolean;
  reading: ReadingSettings;
}

function load(storage: KeyValueStorage): Persisted {
  const fallback: Persisted = {
    locale: DEFAULT_LOCALE,
    onboardingSeen: false,
    reading: { ...DEFAULT_READING_SETTINGS },
  };
  const raw = storage.get(KEY);
  if (!raw) return fallback;
  try {
    const data = JSON.parse(raw) as Partial<Persisted>;
    return {
      locale: data.locale && LOCALES.includes(data.locale) ? data.locale : fallback.locale,
      onboardingSeen: data.onboardingSeen === true,
      reading: {
        theme: data.reading?.theme ?? fallback.reading.theme,
        fontSize: clampFontSize(data.reading?.fontSize ?? fallback.reading.fontSize),
        lineSpacing: data.reading?.lineSpacing ?? fallback.reading.lineSpacing,
      },
    };
  } catch {
    return fallback;
  }
}

/**
 * Device-level preferences: language, onboarding flag and reading appearance.
 * Reading appearance is applied app-wide through `data-theme` on <html>. Signed-in readers also sync it with
 * the API (`/me/reading-preferences`); that sync lives in the reader feature.
 */
export const usePreferencesStore = defineStore('preferences', () => {
  const storage = createWebStorage();
  const initial = load(storage);

  const locale = ref<LocaleCode>(initial.locale);
  const onboardingSeen = ref(initial.onboardingSeen);
  const reading = ref<ReadingSettings>(initial.reading);
  const prefersDark = ref(
    typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)').matches : false,
  );

  const resolvedTheme = computed<ThemeName>(() =>
    resolveTheme(reading.value.theme, prefersDark.value),
  );
  const dir = computed(() => (locale.value === 'ar' ? 'rtl' : 'ltr'));

  function setLocale(next: LocaleCode) {
    locale.value = next;
  }
  function setTheme(theme: ThemeChoice) {
    reading.value = { ...reading.value, theme };
  }
  function setFontSize(size: number) {
    reading.value = { ...reading.value, fontSize: clampFontSize(size) };
  }
  function setLineSpacing(lineSpacing: LineSpacing) {
    reading.value = { ...reading.value, lineSpacing };
  }
  function markOnboardingSeen() {
    onboardingSeen.value = true;
  }

  /** Mirror state onto <html> and storage. Called once from main.ts. */
  function bindDocument(doc: Document = document) {
    if (typeof matchMedia === 'function') {
      matchMedia('(prefers-color-scheme: dark)').addEventListener('change', (e) => {
        prefersDark.value = e.matches;
      });
    }
    watch(
      locale,
      (value) => {
        applyDocumentLocale(value, doc);
      },
      { immediate: true },
    );
    watch(
      resolvedTheme,
      (value) => {
        doc.documentElement.dataset.theme = value;
        applySystemBarsTheme(value); // status / navigation bar icon contrast follows the app theme (native only)
      },
      { immediate: true },
    );
    watch(
      [locale, onboardingSeen, reading],
      () => {
        storage.set(
          KEY,
          JSON.stringify({
            locale: locale.value,
            onboardingSeen: onboardingSeen.value,
            reading: reading.value,
          } satisfies Persisted),
        );
      },
      { deep: true },
    );
  }

  return {
    locale,
    dir,
    onboardingSeen,
    reading,
    resolvedTheme,
    setLocale,
    setTheme,
    setFontSize,
    setLineSpacing,
    markOnboardingSeen,
    bindDocument,
  };
});
