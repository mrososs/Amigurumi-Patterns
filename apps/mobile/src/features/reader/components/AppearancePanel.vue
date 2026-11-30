<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { Check } from '@lucide/vue';
import {
  READING_FONT_SIZE,
  type LineSpacing,
  type LocaleCode,
  type ReadingSettings,
  type ThemeChoice,
} from '@amigurumi/design-tokens';
import { formatNumber } from '@amigurumi/localization';
import { readerCssVars } from '../lib/reading.ts';

/**
 * Reading appearance controls (design 23): live preview, text size slider (15-26), line spacing and theme
 * (Automatic, Light, Dark, Sepia). Pure: it reports changes and the page applies them, so they show instantly.
 */
const props = defineProps<{
  settings: ReadingSettings;
  /** Language of the pattern being read; the preview uses its fonts and size. */
  patternLocale: LocaleCode;
  uiLocale: LocaleCode;
}>();
const emit = defineEmits<{ change: [patch: Partial<ReadingSettings>] }>();
const { t } = useI18n();

const SPACINGS: readonly LineSpacing[] = ['compact', 'normal', 'relaxed'];
const THEMES: readonly ThemeChoice[] = ['system', 'light', 'dark', 'sepia'];

const previewStyle = computed(() => readerCssVars(props.settings, props.patternLocale));
const previewText = computed(() =>
  t('reader.appearance.previewText', {}, { locale: props.patternLocale }),
);
const fill = computed(
  () =>
    `${((props.settings.fontSize - READING_FONT_SIZE.min) / (READING_FONT_SIZE.max - READING_FONT_SIZE.min)) * 100}%`,
);

function onSize(event: Event): void {
  const input = event.target;
  if (input instanceof HTMLInputElement) emit('change', { fontSize: Number(input.value) });
}
function step(delta: number): void {
  emit('change', {
    fontSize: Math.min(
      READING_FONT_SIZE.max,
      Math.max(READING_FONT_SIZE.min, props.settings.fontSize + delta),
    ),
  });
}
</script>

<template>
  <div class="ag-appear">
    <section>
      <h3 class="ag-appear__label">{{ t('reader.appearance.preview') }}</h3>
      <div
        class="ag-appear__preview"
        :style="previewStyle"
        :lang="patternLocale"
        :dir="patternLocale === 'ar' ? 'rtl' : 'ltr'"
        data-testid="appearance-preview"
      >
        {{ previewText }}
      </div>
    </section>

    <section>
      <h3 id="ag-size-label" class="ag-appear__label">{{ t('reader.appearance.textSize') }}</h3>
      <div class="ag-appear__size">
        <button
          type="button"
          class="ag-appear__a is-small"
          :aria-label="t('reader.appearance.smaller')"
          :disabled="settings.fontSize <= READING_FONT_SIZE.min"
          @click="step(-1)"
        >
          A
        </button>
        <input
          class="ag-appear__range"
          type="range"
          :min="READING_FONT_SIZE.min"
          :max="READING_FONT_SIZE.max"
          step="1"
          :value="settings.fontSize"
          :style="{ '--fill': fill }"
          aria-labelledby="ag-size-label"
          :aria-valuetext="formatNumber(settings.fontSize, uiLocale)"
          @input="onSize"
        />
        <button
          type="button"
          class="ag-appear__a is-large"
          :aria-label="t('reader.appearance.larger')"
          :disabled="settings.fontSize >= READING_FONT_SIZE.max"
          @click="step(1)"
        >
          A
        </button>
        <output class="ag-appear__value">{{ formatNumber(settings.fontSize, uiLocale) }}</output>
      </div>
    </section>

    <section>
      <h3 id="ag-spacing-label" class="ag-appear__label">
        {{ t('reader.appearance.lineSpacing') }}
      </h3>
      <div class="ag-appear__seg" role="radiogroup" aria-labelledby="ag-spacing-label">
        <button
          v-for="option in SPACINGS"
          :key="option"
          type="button"
          role="radio"
          class="ag-appear__seg-btn"
          :class="{ 'is-on': settings.lineSpacing === option }"
          :aria-checked="settings.lineSpacing === option"
          @click="emit('change', { lineSpacing: option })"
        >
          {{ t(`reader.appearance.spacing.${option}`) }}
        </button>
      </div>
    </section>

    <section>
      <h3 id="ag-theme-label" class="ag-appear__label">{{ t('reader.appearance.theme') }}</h3>
      <div class="ag-appear__themes" role="radiogroup" aria-labelledby="ag-theme-label">
        <button
          v-for="option in THEMES"
          :key="option"
          type="button"
          role="radio"
          class="ag-appear__theme"
          :class="{ 'is-on': settings.theme === option }"
          :aria-checked="settings.theme === option"
          @click="emit('change', { theme: option })"
        >
          <span class="ag-appear__swatch" :data-swatch="option" aria-hidden="true">
            Aa
            <span v-if="settings.theme === option" class="ag-appear__tick">
              <Check :size="14" :stroke-width="2.5" />
            </span>
          </span>
          <span class="ag-appear__theme-name">{{ t(`theme.${option}`) }}</span>
        </button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.ag-appear {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-5);
}
.ag-appear__label {
  margin: 0 0 8px;
  font-size: 12.5px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.ag-appear__preview {
  padding: 14px 16px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-bg);
  color: var(--ag-ink);
  font-family: var(--ag-font-reading);
  font-size: var(--ag-reading-size);
  line-height: var(--ag-reading-lh);
  overflow-wrap: anywhere;
}
.ag-appear__size {
  display: flex;
  align-items: center;
  gap: 8px;
}
.ag-appear__a {
  inline-size: 44px;
  block-size: 44px;
  flex: none;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-ink2);
  font-family: var(--ag-font-ui);
  font-weight: 700;
  cursor: pointer;
}
.ag-appear__a.is-small {
  font-size: 14px;
}
.ag-appear__a.is-large {
  font-size: 22px;
}
.ag-appear__a:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.ag-appear__a:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.ag-appear__value {
  inline-size: 34px;
  text-align: end;
  font-size: 12.5px;
  color: var(--ag-mut);
}
.ag-appear__range {
  flex: 1;
  min-inline-size: 0;
  block-size: 44px;
  margin: 0;
  background: transparent;
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
  accent-color: var(--ag-pri);
}
.ag-appear__range::-webkit-slider-runnable-track {
  block-size: 6px;
  border-radius: 3px;
  background: linear-gradient(
    to right,
    var(--ag-pri) var(--fill, 50%),
    var(--ag-line) var(--fill, 50%)
  );
}
[dir='rtl'] .ag-appear__range::-webkit-slider-runnable-track {
  background: linear-gradient(
    to left,
    var(--ag-pri) var(--fill, 50%),
    var(--ag-line) var(--fill, 50%)
  );
}
.ag-appear__range::-webkit-slider-thumb {
  -webkit-appearance: none;
  inline-size: 24px;
  block-size: 24px;
  margin-block-start: -9px;
  border: 3px solid var(--ag-surf);
  border-radius: 50%;
  background: var(--ag-pri);
  box-shadow: var(--ag-e1);
}
.ag-appear__range::-moz-range-track {
  block-size: 6px;
  border-radius: 3px;
  background: var(--ag-line);
}
.ag-appear__range::-moz-range-progress {
  block-size: 6px;
  border-radius: 3px;
  background: var(--ag-pri);
}
.ag-appear__range::-moz-range-thumb {
  inline-size: 18px;
  block-size: 18px;
  border: 3px solid var(--ag-surf);
  border-radius: 50%;
  background: var(--ag-pri);
}
.ag-appear__range:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
  border-radius: 8px;
}
.ag-appear__seg {
  display: flex;
  gap: 6px;
  padding: 4px;
  border-radius: 14px;
  background: var(--ag-sunk);
}
.ag-appear__seg-btn {
  flex: 1;
  min-block-size: 44px;
  border: 0;
  border-radius: 10px;
  background: transparent;
  color: var(--ag-mut);
  font-family: var(--ag-font-ui);
  font-size: 13.5px;
  font-weight: 700;
  cursor: pointer;
}
.ag-appear__seg-btn.is-on {
  background: var(--ag-surf);
  color: var(--ag-ink);
  box-shadow: 0 1px 2px rgba(43, 31, 30, 0.14);
}
.ag-appear__seg-btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.ag-appear__themes {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 10px;
}
.ag-appear__theme {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 0 0;
  border: 0;
  background: transparent;
  cursor: pointer;
}
.ag-appear__theme:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
  border-radius: 14px;
}
.ag-appear__swatch {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 100%;
  block-size: 68px;
  border: 2px solid var(--ag-line2);
  border-radius: 14px;
  font-family: var(--ag-font-reading);
  font-size: 22px;
}
.ag-appear__swatch[data-swatch='light'] {
  background: #fbf6f0;
  color: #2b1f1e;
}
.ag-appear__swatch[data-swatch='dark'] {
  background: #1b1415;
  color: #f6ece7;
}
.ag-appear__swatch[data-swatch='sepia'] {
  background: #f3e7d0;
  color: #43331f;
}
.ag-appear__swatch[data-swatch='system'] {
  background: linear-gradient(115deg, #fbf6f0 0 50%, #1b1415 50% 100%);
  color: #d81b60;
}
.is-on .ag-appear__swatch {
  border-color: var(--ag-pri);
}
.ag-appear__tick {
  position: absolute;
  inset-block-start: -8px;
  inset-inline-end: -6px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 22px;
  block-size: 22px;
  border-radius: 50%;
  background: var(--ag-pri);
  color: var(--ag-onpri);
}
.ag-appear__theme-name {
  font-size: 13px;
  font-weight: 600;
  color: var(--ag-ink);
}
.is-on .ag-appear__theme-name {
  font-weight: 800;
}
</style>
