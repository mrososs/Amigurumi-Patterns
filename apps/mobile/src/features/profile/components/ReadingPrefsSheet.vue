<script setup lang="ts">
import { IonModal } from '@ionic/vue';
import { Minus, Plus } from '@lucide/vue';
import { AgChip } from '@amigurumi/ui';
import { ICON_STROKE, READING_FONT_SIZE, THEME_NAMES } from '@amigurumi/design-tokens';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';

/**
 * Reading appearance from Settings (theme and text size). It writes the same device preferences the reader's
 * appearance sheet uses, and previews the result with a short line of text.
 */
defineProps<{ open: boolean }>();
const emit = defineEmits<{ close: [] }>();
const { t, n } = useLocale();
const preferences = usePreferencesStore();
const THEMES = ['system', ...THEME_NAMES] as const;
</script>

<template>
  <ion-modal
    class="mb-sheet"
    :is-open="open"
    :initial-breakpoint="0.55"
    :breakpoints="[0, 0.55, 0.9]"
    @did-dismiss="emit('close')"
  >
    <div class="mb-readprefs" role="dialog" :aria-label="t('profile.settings.reading.title')">
      <h2 class="mb-readprefs__title">{{ t('profile.settings.reading.title') }}</h2>

      <section>
        <h3 class="mb-readprefs__label">{{ t('profile.settings.reading.theme') }}</h3>
        <div class="mb-readprefs__chips mb-chips">
          <AgChip
            v-for="theme in THEMES"
            :key="theme"
            :selected="preferences.reading.theme === theme"
            @click="preferences.setTheme(theme)"
          >
            {{ t(`theme.${theme}`) }}
          </AgChip>
        </div>
      </section>

      <section>
        <h3 class="mb-readprefs__label">{{ t('profile.settings.reading.size') }}</h3>
        <div class="mb-readprefs__size">
          <button
            type="button"
            class="mb-readprefs__step"
            :aria-label="t('profile.settings.reading.smaller')"
            :disabled="preferences.reading.fontSize <= READING_FONT_SIZE.min"
            @click="preferences.setFontSize(preferences.reading.fontSize - 1)"
          >
            <Minus :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </button>
          <output class="mb-readprefs__value" aria-live="polite">{{
            n(preferences.reading.fontSize)
          }}</output>
          <button
            type="button"
            class="mb-readprefs__step"
            :aria-label="t('profile.settings.reading.larger')"
            :disabled="preferences.reading.fontSize >= READING_FONT_SIZE.max"
            @click="preferences.setFontSize(preferences.reading.fontSize + 1)"
          >
            <Plus :size="18" :stroke-width="ICON_STROKE" aria-hidden="true" />
          </button>
        </div>
      </section>

      <p class="mb-readprefs__sample" :style="{ fontSize: `${preferences.reading.fontSize}px` }">
        {{ t('profile.settings.reading.sample') }}
      </p>
    </div>
  </ion-modal>
</template>

<style>
.mb-readprefs {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-5);
  padding: var(--ag-space-5) var(--ag-page-margin) calc(var(--ag-space-6) + var(--ag-safe-bottom));
  color: var(--ag-ink);
}
.mb-readprefs__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h2-size);
  font-weight: var(--ag-h2-weight);
}
.mb-readprefs__label {
  margin: 0 0 var(--ag-space-3);
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.mb-readprefs__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-2);
}
.mb-readprefs__size {
  display: flex;
  align-items: center;
  gap: var(--ag-space-4);
}
.mb-readprefs__step {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: var(--ag-target);
  block-size: var(--ag-target);
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-pill);
  background: var(--ag-surf);
  color: var(--ag-ink);
  cursor: pointer;
}
.mb-readprefs__step:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}
.mb-readprefs__value {
  min-inline-size: 2.5ch;
  font-size: 17px;
  font-weight: 700;
  text-align: center;
}
.mb-readprefs__sample {
  margin: 0;
  padding: var(--ag-space-4);
  border-radius: var(--ag-radius-md);
  background: var(--ag-sunk);
  font-family: var(--ag-font-reading);
  line-height: var(--ag-reading-lh);
}
</style>
