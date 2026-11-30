<script setup lang="ts">
import { computed } from 'vue';
import { READING_FONT_SIZE } from '@amigurumi/design-tokens';
import { formatNumber } from '@amigurumi/localization';
import { AgSegmented } from '../../src/index.ts';
import { t } from '../i18n.ts';
import { LINE_SPACINGS, readingVars, state } from '../state.ts';
import CopyButton from './CopyButton.vue';

const spacingOptions = computed(() =>
  LINE_SPACINGS.map((value) => ({ value, label: t(`spacing_${value}`) })),
);

const cssText = computed(
  () =>
    `--ag-reading-size: ${readingVars.value['--ag-reading-size']}; --ag-reading-lh: ${readingVars.value['--ag-reading-lh']};`,
);
</script>

<template>
  <div class="sc-reading-controls">
    <div class="sc-slider">
      <label for="sc-reading-size" class="sc-slider__label">{{ t('readingSize') }}</label>
      <input
        id="sc-reading-size"
        v-model.number="state.fontSize"
        type="range"
        :min="READING_FONT_SIZE.min"
        :max="READING_FONT_SIZE.max"
        step="1"
        class="sc-slider__input"
      />
      <output class="sc-slider__value" for="sc-reading-size">
        {{ formatNumber(state.fontSize, state.locale) }}px
      </output>
    </div>
    <AgSegmented v-model="state.lineSpacing" :options="spacingOptions" :label="t('lineSpacing')" />
    <div class="sc-reading-controls__vars">
      <code dir="ltr">{{ cssText }}</code>
      <CopyButton compact :value="cssText" :label="t('readingVars')" />
    </div>
  </div>
</template>
