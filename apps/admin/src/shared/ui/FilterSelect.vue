<script setup lang="ts">
import { useId } from 'vue';
import { ChevronDown } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

export interface FilterOption {
  value: string;
  label: string;
}

defineProps<{ label: string; options: readonly FilterOption[]; modelValue: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
const id = useId();
</script>

<template>
  <div class="fsel">
    <label :for="id" class="fsel__label">{{ label }}:</label>
    <select
      :id="id"
      class="fsel__select"
      :value="modelValue"
      @change="emit('update:modelValue', ($event.target as HTMLSelectElement).value)"
    >
      <option v-for="option in options" :key="option.value" :value="option.value">
        {{ option.label }}
      </option>
    </select>
    <ChevronDown
      class="fsel__chev"
      :size="iconSizes.inline"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
  </div>
</template>

<style scoped>
.fsel {
  position: relative;
  display: inline-flex;
  align-items: center;
  gap: var(--ag-space-2);
  block-size: 42px;
  padding-inline: 12px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  font-size: 13.5px;
}
.fsel:focus-within {
  border-color: var(--ag-pri);
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.fsel__label {
  color: var(--ag-mut);
  white-space: nowrap;
}
.fsel__select {
  appearance: none;
  flex: 1;
  min-inline-size: 0;
  padding: 0;
  padding-inline-end: 22px;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  font-weight: 700;
  cursor: pointer;
}
.fsel__select:focus {
  outline: none;
}
.fsel__chev {
  position: absolute;
  inset-inline-end: 10px;
  pointer-events: none;
  color: var(--ag-mut);
}
</style>
