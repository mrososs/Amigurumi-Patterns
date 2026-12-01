import { computed, ref, watch, type Ref } from 'vue';
import {
  THEME_NAMES,
  clampFontSize,
  type LocaleCode,
  type ThemeName,
} from '@amigurumi/design-tokens';
import { DEFAULT_PREVIEW_SETTINGS, type PreviewSettings } from '../model/previewTheme.ts';

const KEY = 'amg-admin:preview';

interface Stored {
  theme: ThemeName;
  fontSize: number;
}

function load(): Stored {
  const fallback: Stored = {
    theme: DEFAULT_PREVIEW_SETTINGS.theme,
    fontSize: DEFAULT_PREVIEW_SETTINGS.fontSize,
  };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fallback;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return fallback;
    const { theme, fontSize } = parsed as Record<string, unknown>;
    return {
      theme: THEME_NAMES.find((name) => name === theme) ?? fallback.theme,
      fontSize: typeof fontSize === 'number' ? clampFontSize(fontSize) : fallback.fontSize,
    };
  } catch {
    return fallback;
  }
}

/**
 * Preview theme, font size and language. Theme and size are a per-viewer convenience (remembered in this
 * browser only); the language follows the article's language until the author picks another one.
 */
export function usePreviewSettings(articleLocale: Ref<LocaleCode>) {
  const stored = load();
  const theme = ref<ThemeName>(stored.theme);
  const fontSize = ref(stored.fontSize);
  const override = ref<LocaleCode | null>(null);

  watch(articleLocale, () => {
    override.value = null;
  });
  watch([theme, fontSize], () => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ theme: theme.value, fontSize: fontSize.value }));
    } catch {
      // storage unavailable: the choice lasts for this page only
    }
  });

  const locale = computed<LocaleCode>({
    get: () => override.value ?? articleLocale.value,
    set: (value) => {
      override.value = value;
    },
  });

  const settings = computed<PreviewSettings>(() => ({
    theme: theme.value,
    locale: locale.value,
    fontSize: fontSize.value,
    lineSpacing: DEFAULT_PREVIEW_SETTINGS.lineSpacing,
  }));

  return { theme, fontSize, locale, settings };
}

export type PreviewSettingsHandle = ReturnType<typeof usePreviewSettings>;
