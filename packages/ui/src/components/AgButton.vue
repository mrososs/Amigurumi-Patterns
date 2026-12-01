<script setup lang="ts">
withDefaults(
  defineProps<{
    variant?: 'primary' | 'secondary' | 'soft' | 'ghost' | 'danger';
    size?: 'lg' | 'md' | 'sm';
    type?: 'button' | 'submit';
    disabled?: boolean;
    loading?: boolean;
    block?: boolean;
  }>(),
  { variant: 'primary', size: 'md', type: 'button', disabled: false, loading: false, block: false },
);
</script>

<template>
  <button
    class="ag-btn"
    :class="[
      `ag-btn--${variant}`,
      `ag-btn--${size}`,
      { 'ag-btn--block': block, 'is-loading': loading },
    ]"
    :type="type"
    :disabled="disabled || loading"
    :aria-busy="loading || undefined"
  >
    <span v-if="loading" class="ag-btn__spinner" aria-hidden="true" />
    <slot />
  </button>
</template>
