<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import {
  READING_FONT_SIZE,
  clampFontSize,
  type LocaleCode,
  type ThemeName,
} from '@amigurumi/design-tokens';
import SegmentedControl from './SegmentedControl.vue';

defineProps<{ hideFontSize?: boolean }>();
const theme = defineModel<ThemeName>('theme', { required: true });
const locale = defineModel<LocaleCode>('locale', { required: true });
const fontSize = defineModel<number>('fontSize', { required: true });
const { t } = useI18n();

function onSize(event: Event) {
  if (event.target instanceof HTMLInputElement)
    fontSize.value = clampFontSize(Number(event.target.value));
}
</script>

<template>
  <div class="ed-pcontrols">
    <SegmentedControl
      v-model="locale"
      :label="t('adminEditor.preview.language')"
      :options="[
        { value: 'ar', label: 'العربية', dir: 'rtl' },
        { value: 'en', label: 'English', dir: 'ltr' },
      ]"
    />
    <SegmentedControl
      v-model="theme"
      :label="t('adminEditor.preview.theme')"
      :options="[
        { value: 'light', label: t('theme.light') },
        { value: 'dark', label: t('theme.dark') },
        { value: 'sepia', label: t('theme.sepia') },
      ]"
    />
    <label v-if="!hideFontSize" class="ed-pcontrols__size">
      <span>{{ t('adminEditor.preview.fontSize') }}</span>
      <input
        type="range"
        :min="READING_FONT_SIZE.min"
        :max="READING_FONT_SIZE.max"
        step="1"
        :value="fontSize"
        :aria-valuetext="`${fontSize}px`"
        @input="onSize"
      />
      <output>{{ fontSize }}</output>
    </label>
  </div>
</template>
