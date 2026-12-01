<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Check } from '@lucide/vue';
import type { NotebookColor } from '@amigurumi/contracts';
import { ICON_STROKE } from '@amigurumi/design-tokens';
import { NOTE_COLORS } from '../lib/model.ts';

/** The six note colours (plain plus the five highlight tokens). Radio-group semantics, 44px hit areas. */
const model = defineModel<NotebookColor>({ required: true });
const { t } = useI18n();

const background = (color: NotebookColor): string =>
  color === 'default' ? 'var(--ag-surf)' : `var(--ag-hl-${color})`;
</script>

<template>
  <div class="nb-colors" role="radiogroup" :aria-label="t('notebook.colors.label')">
    <button
      v-for="color in NOTE_COLORS"
      :key="color"
      type="button"
      role="radio"
      class="nb-colors__btn"
      :aria-checked="model === color"
      :aria-label="t(`notebook.colors.${color}`)"
      :data-testid="`color-${color}`"
      @click="model = color"
    >
      <span
        class="nb-colors__dot"
        :class="{ 'is-selected': model === color }"
        :style="{ background: background(color) }"
      >
        <Check
          v-if="model === color"
          :size="16"
          :stroke-width="ICON_STROKE + 0.75"
          aria-hidden="true"
        />
      </span>
    </button>
  </div>
</template>

<style scoped>
.nb-colors {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0;
}
.nb-colors__btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 48px;
  block-size: 48px;
  padding: 0;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  cursor: pointer;
}
.nb-colors__btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -2px;
}
.nb-colors__dot {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  inline-size: 34px;
  block-size: 34px;
  border-radius: var(--ag-radius-pill);
  color: var(--ag-ink);
  box-shadow: inset 0 0 0 1.5px var(--ag-line2);
}
.nb-colors__dot.is-selected {
  box-shadow:
    0 0 0 2px var(--ag-surf),
    0 0 0 4px var(--ag-ink);
}
</style>
