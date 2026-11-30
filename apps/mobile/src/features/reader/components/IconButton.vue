<script setup lang="ts">
withDefaults(
  defineProps<{
    label: string;
    pressed?: boolean;
    disabled?: boolean;
    /** `accent` paints the icon in the primary colour (e.g. a saved bookmark). */
    tone?: 'default' | 'accent' | 'muted' | 'danger';
    size?: 'md' | 'sm';
  }>(),
  { pressed: undefined, disabled: false, tone: 'default', size: 'md' },
);
</script>

<template>
  <button
    type="button"
    class="ag-icon-btn"
    :class="[`is-${tone}`, `is-${size}`]"
    :aria-label="label"
    :aria-pressed="pressed"
    :disabled="disabled"
  >
    <slot />
  </button>
</template>

<style scoped>
.ag-icon-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex: none;
  inline-size: var(--ag-target);
  block-size: var(--ag-target);
  padding: 0;
  border: 0;
  border-radius: var(--ag-radius-pill);
  background: transparent;
  color: var(--ag-ink);
  cursor: pointer;
}
.ag-icon-btn.is-sm {
  inline-size: 44px;
  block-size: 44px;
}
.ag-icon-btn:hover:not(:disabled) {
  background: var(--ag-sunk);
}
.ag-icon-btn:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.ag-icon-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.ag-icon-btn.is-accent {
  color: var(--ag-pri);
}
.ag-icon-btn.is-muted {
  color: var(--ag-mut);
}
.ag-icon-btn.is-danger {
  color: var(--ag-error);
}
</style>
