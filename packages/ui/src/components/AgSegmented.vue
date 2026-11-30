<script setup lang="ts" generic="T extends string">
import { useId } from 'vue';
import type { SegmentedOption } from '../types.ts';

withDefaults(
  defineProps<{
    options: readonly SegmentedOption<T>[];
    /** Accessible name of the group (required: a radio group without a name is unlabelled). */
    label: string;
    size?: 'md' | 'lg';
  }>(),
  { size: 'md' },
);

const model = defineModel<T>({ required: true });
const name = `ag-seg-${useId()}`;
</script>

<template>
  <div class="ag-segmented" :class="`ag-segmented--${size}`" role="radiogroup" :aria-label="label">
    <label v-for="option in options" :key="option.value" class="ag-segmented__item">
      <input
        v-model="model"
        class="ag-segmented__input ag-visually-hidden"
        type="radio"
        :name="name"
        :value="option.value"
        :disabled="option.disabled"
      />
      <span class="ag-segmented__text">{{ option.label }}</span>
    </label>
  </div>
</template>
