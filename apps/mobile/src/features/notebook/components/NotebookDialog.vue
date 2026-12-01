<script setup lang="ts">
import { nextTick, ref, useId, watch } from 'vue';
import { useBackClosable } from '../../../shared/components/useBackClosable.ts';

/**
 * A small confirmation dialog (delete, leave without saving, changed elsewhere, restore draft). Plain markup so it
 * behaves the same on every device and in tests: `role="alertdialog"`, focus moves into it, Escape and the backdrop
 * close it unless `dismissable` is false (a choice that must be made).
 */
const props = withDefaults(
  defineProps<{ open: boolean; title: string; body?: string; dismissable?: boolean }>(),
  { body: undefined, dismissable: true },
);
const emit = defineEmits<{ close: [] }>();

const id = useId();
const panel = ref<HTMLElement | null>(null);

watch(
  () => props.open,
  async (open) => {
    if (!open) return;
    await nextTick();
    panel.value?.focus();
  },
  { immediate: true },
);

function dismiss(): void {
  if (props.dismissable) emit('close');
}
// Android Back closes the dialog like Escape does. A dialog that must be answered ignores it, but Back still does not leave.
useBackClosable(() => props.open, dismiss);
</script>

<template>
  <div v-if="open" class="nb-dialog" @keydown.esc.stop="dismiss">
    <div class="nb-dialog__backdrop" @click="dismiss" />
    <div
      ref="panel"
      class="nb-dialog__panel"
      role="alertdialog"
      aria-modal="true"
      tabindex="-1"
      :aria-labelledby="`${id}-title`"
      :aria-describedby="body ? `${id}-body` : undefined"
    >
      <h2 :id="`${id}-title`" class="nb-dialog__title">{{ title }}</h2>
      <p v-if="body" :id="`${id}-body`" class="nb-dialog__body">{{ body }}</p>
      <slot />
      <div class="nb-dialog__actions"><slot name="actions" /></div>
    </div>
  </div>
</template>

<style scoped>
.nb-dialog {
  position: fixed;
  inset: 0;
  z-index: 1000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: var(--ag-space-4);
  padding-block-end: calc(var(--ag-space-4) + var(--ag-safe-bottom));
}
.nb-dialog__backdrop {
  position: absolute;
  inset: 0;
  background: rgba(43, 31, 30, 0.45);
}
.nb-dialog__panel {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
  inline-size: min(100%, 420px);
  max-block-size: 90%;
  overflow-y: auto;
  padding: var(--ag-space-5);
  border-radius: var(--ag-radius-xl);
  background: var(--ag-surf);
  box-shadow: var(--ag-e3);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
}
.nb-dialog__panel:focus-visible {
  outline: none;
}
.nb-dialog__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: 19px;
  font-weight: 600;
  line-height: 1.4;
}
.nb-dialog__body {
  margin: 0;
  color: var(--ag-ink2);
  font-size: 14.5px;
  line-height: 1.6;
}
.nb-dialog__actions {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
  margin-block-start: var(--ag-space-2);
}
@media (min-width: 600px) {
  .nb-dialog {
    align-items: center;
  }
}
</style>
