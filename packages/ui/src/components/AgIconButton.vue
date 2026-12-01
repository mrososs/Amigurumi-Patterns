<script setup lang="ts">
withDefaults(
  defineProps<{
    /** Accessible name. Icon buttons have no visible text, so this is required. */
    label: string;
    variant?: 'ghost' | 'soft' | 'solid';
    size?: 'md' | 'sm';
    /** Toggle buttons: reflected as aria-pressed. Leave undefined for plain actions. */
    pressed?: boolean;
    disabled?: boolean;
    loading?: boolean;
    type?: 'button' | 'submit';
  }>(),
  {
    variant: 'ghost',
    size: 'md',
    pressed: undefined,
    disabled: false,
    loading: false,
    type: 'button',
  },
);
</script>

<template>
  <button
    class="ag-icon-btn"
    :class="[`ag-icon-btn--${variant}`, `ag-icon-btn--${size}`, { 'is-loading': loading }]"
    :type="type"
    :aria-label="label"
    :aria-pressed="pressed"
    :aria-busy="loading || undefined"
    :disabled="disabled || loading"
  >
    <span v-if="loading" class="ag-btn__spinner" aria-hidden="true" />
    <slot v-else />
  </button>
</template>
