<script setup lang="ts">
import { useId } from 'vue';

withDefaults(defineProps<{ label: string; min: number; max: number; step?: number }>(), {
  step: 1,
});
const model = defineModel<number>({ required: true });
const id = `sc-rng-${useId()}`;
</script>

<template>
  <div class="sc-slider">
    <label :for="id" class="sc-slider__label">{{ label }}</label>
    <input
      :id="id"
      v-model.number="model"
      type="range"
      :min="min"
      :max="max"
      :step="step"
      class="sc-slider__input"
    />
    <output :for="id" class="sc-slider__value" dir="ltr">{{ model }}</output>
  </div>
</template>
