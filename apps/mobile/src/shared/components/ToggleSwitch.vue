<script setup lang="ts">
/** Accessible on/off switch (48 × 28). The thumb sits at the inline end when on, so it mirrors in RTL. */
const model = defineModel<boolean>({ required: true });
defineProps<{ label: string; disabled?: boolean }>();
</script>

<template>
  <button
    type="button"
    role="switch"
    class="mb-switch"
    :class="{ 'is-on': model }"
    :aria-checked="model"
    :aria-label="label"
    :disabled="disabled"
    @click.stop="model = !model"
  >
    <span class="mb-switch__thumb" />
  </button>
</template>

<style>
.mb-switch {
  display: flex;
  align-items: center;
  justify-content: flex-start;
  inline-size: 48px;
  block-size: 28px;
  padding: 3px;
  border: 0;
  border-radius: 14px;
  background: var(--ag-line2);
  cursor: pointer;
  flex: none;
  transition: background 120ms;
}
.mb-switch.is-on {
  justify-content: flex-end;
  background: var(--ag-pri);
}
.mb-switch:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}
.mb-switch__thumb {
  inline-size: 22px;
  block-size: 22px;
  border-radius: 11px;
  background: var(--ag-surf);
  box-shadow: var(--ag-e1);
}
</style>
