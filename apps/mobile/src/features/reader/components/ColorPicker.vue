<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Check } from '@lucide/vue';
import { HighlightColorSchema, type HighlightColor } from '@amigurumi/contracts';
import { ICON_STROKE } from '@amigurumi/design-tokens';

/** The five highlight colours of the design. Radio-group semantics; each hit area is at least 44px. */
defineProps<{
  modelValue: HighlightColor;
  /** `dark` is used on the inverse (ink-coloured) selection toolbar. */
  surface?: 'light' | 'dark';
  /** Dot diameter in px. */
  dot?: number;
}>();
const emit = defineEmits<{ 'update:modelValue': [value: HighlightColor] }>();
const { t } = useI18n();
const colors = HighlightColorSchema.options;
</script>

<template>
  <div class="ag-colors" role="radiogroup" :aria-label="t('reader.selection.colour')">
    <button
      v-for="color in colors"
      :key="color"
      type="button"
      role="radio"
      class="ag-colors__btn"
      :aria-checked="modelValue === color"
      :aria-label="t(`reader.selection.colours.${color}`)"
      @pointerdown.prevent
      @click="emit('update:modelValue', color)"
    >
      <span
        class="ag-colors__dot"
        :class="[{ 'is-selected': modelValue === color }, `on-${surface ?? 'light'}`]"
        :style="{
          background: `var(--ag-hl-${color})`,
          inlineSize: `${dot ?? 30}px`,
          blockSize: `${dot ?? 30}px`,
        }"
      >
        <Check
          v-if="modelValue === color"
          :size="16"
          :stroke-width="ICON_STROKE + 0.75"
          aria-hidden="true"
        />
      </span>
    </button>
  </div>
</template>

<style scoped>
.ag-colors {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0;
}
.ag-colors__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 44px;
  block-size: 44px;
  padding: 0;
  border: 0;
  background: transparent;
  cursor: pointer;
  border-radius: var(--ag-radius-pill);
}
.ag-colors__btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -2px;
}
.ag-colors__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--ag-radius-pill);
  color: var(--ag-ink);
  box-shadow: inset 0 0 0 1px rgba(43, 31, 30, 0.2);
}
.ag-colors__dot.is-selected.on-light {
  box-shadow:
    0 0 0 2px var(--ag-surf),
    0 0 0 4px var(--ag-ink);
}
.ag-colors__dot.is-selected.on-dark {
  box-shadow:
    0 0 0 2px var(--ag-ink),
    0 0 0 4px var(--ag-bg);
}
</style>
