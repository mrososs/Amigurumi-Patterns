<script setup lang="ts">
import { Search } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

defineProps<{ modelValue: string; placeholder: string; label: string }>();
const emit = defineEmits<{ 'update:modelValue': [value: string] }>();
</script>

<template>
  <div class="search" role="search">
    <Search :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    <input
      class="search__input"
      type="search"
      :value="modelValue"
      :placeholder="placeholder"
      :aria-label="label"
      maxlength="100"
      @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)"
    />
  </div>
</template>

<style scoped>
.search {
  display: flex;
  align-items: center;
  gap: var(--ag-space-2);
  block-size: 42px;
  inline-size: min(320px, 100%);
  padding-inline: 12px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  color: var(--ag-mut);
}
.search:focus-within {
  border-color: var(--ag-pri);
  box-shadow: 0 0 0 3px var(--ag-soft);
}
.search__input {
  flex: 1;
  min-inline-size: 0;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  font-size: 13.5px;
}
.search__input:focus {
  outline: none;
}
</style>
