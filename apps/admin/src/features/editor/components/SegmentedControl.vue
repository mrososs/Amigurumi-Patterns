<script setup lang="ts" generic="T extends string | number">
defineProps<{
  label: string;
  modelValue: T;
  options: readonly { value: T; label: string; dir?: 'ltr' | 'rtl' }[];
  disabled?: boolean;
}>();
defineEmits<{ 'update:modelValue': [value: T] }>();
</script>

<template>
  <div class="ed-seg" role="group" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      class="ed-seg__btn"
      :class="{ 'is-on': option.value === modelValue }"
      type="button"
      :disabled="disabled"
      :aria-pressed="option.value === modelValue"
      :dir="option.dir"
      @click="$emit('update:modelValue', option.value)"
    >
      {{ option.label }}
    </button>
  </div>
</template>
