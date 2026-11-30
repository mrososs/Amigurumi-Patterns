<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { CircleAlert, CircleCheck, X } from '@lucide/vue';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useToast } from '../composables/useToast.ts';

const { t } = useI18n();
const { toasts, dismiss } = useToast();
</script>

<template>
  <div class="toasts" role="region" :aria-label="t('adminShell.toast.region')">
    <div
      v-for="toast in toasts"
      :key="toast.id"
      class="toast"
      :class="`toast--${toast.kind}`"
      :role="toast.kind === 'error' ? 'alert' : 'status'"
    >
      <CircleCheck
        v-if="toast.kind === 'success'"
        :size="iconSizes.nav"
        :stroke-width="ICON_STROKE"
        aria-hidden="true"
      />
      <CircleAlert v-else :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
      <span class="toast__text">{{ toast.message }}</span>
      <button
        type="button"
        class="toast__close"
        :aria-label="t('adminShell.toast.dismiss')"
        @click="dismiss(toast.id)"
      >
        <X :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.toasts {
  position: fixed;
  inset-block-end: var(--ag-space-5);
  inset-inline-start: 50%;
  transform: translateX(-50%);
  z-index: 80;
  display: grid;
  gap: var(--ag-space-2);
  inline-size: min(420px, calc(100vw - 32px));
  pointer-events: none;
}
[dir='rtl'] .toasts {
  transform: translateX(50%);
}
.toast {
  pointer-events: auto;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 14px;
  background: var(--ag-ink);
  color: var(--ag-bg);
  font-size: 14px;
  box-shadow: var(--ag-e2);
}
.toast--error {
  background: color-mix(in srgb, var(--ag-error) 14%, var(--ag-surf));
  color: var(--ag-error);
  border: 1px solid color-mix(in srgb, var(--ag-error) 40%, var(--ag-line));
}
.toast__text {
  flex: 1;
  min-inline-size: 0;
}
.toast__close {
  display: inline-grid;
  place-items: center;
  inline-size: 28px;
  block-size: 28px;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: inherit;
  cursor: pointer;
}
.toast__close:hover {
  background: rgba(255, 255, 255, 0.14);
}
</style>
