<script setup lang="ts">
withDefaults(defineProps<{ label?: string; disabled?: boolean }>(), {
  label: undefined,
  disabled: false,
});

const model = defineModel<boolean>({ default: false });
</script>

<template>
  <label class="ag-switch" :class="{ 'is-disabled': disabled }">
    <input
      v-model="model"
      class="ag-switch__input ag-visually-hidden"
      type="checkbox"
      role="switch"
      :disabled="disabled"
      :aria-checked="model"
    />
    <span class="ag-switch__track" aria-hidden="true"><span class="ag-switch__thumb" /></span>
    <span v-if="label || $slots.default" class="ag-switch__label"
      ><slot>{{ label }}</slot></span
    >
  </label>
</template>
