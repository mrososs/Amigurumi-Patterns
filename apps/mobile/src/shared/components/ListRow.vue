<script setup lang="ts">
import { computed, type Component } from 'vue';
import { ChevronRight } from '@lucide/vue';
import { ICON_STROKE } from '@amigurumi/design-tokens';

/**
 * One row of a `ListGroup`: leading icon, label, optional value and chevron. It is a link when `to` is given,
 * otherwise a button; `danger` colours destructive rows. The trailing slot hosts switches.
 */
const props = withDefaults(
  defineProps<{
    icon: Component;
    label: string;
    value?: string;
    to?: string;
    chevron?: boolean;
    danger?: boolean;
    /** Rows that only host a control (a switch) are not themselves interactive. */
    static?: boolean;
  }>(),
  { value: '', to: '', chevron: false, danger: false, static: false },
);
const emit = defineEmits<{ select: [] }>();

const tag = computed(() => (props.static ? 'div' : props.to ? 'router-link' : 'button'));
const attrs = computed(() =>
  props.to ? { to: props.to } : props.static ? {} : { type: 'button' as const },
);
</script>

<template>
  <component
    :is="tag"
    v-bind="attrs"
    class="mb-row"
    :class="{ 'is-danger': danger }"
    @click="!static && emit('select')"
  >
    <component
      :is="icon"
      class="mb-row__icon"
      :size="21"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
    <span class="mb-row__label">{{ label }}</span>
    <span v-if="value" class="mb-row__value">{{ value }}</span>
    <slot />
    <ChevronRight
      v-if="chevron"
      class="mb-row__chevron mb-flip"
      :size="19"
      :stroke-width="ICON_STROKE"
      aria-hidden="true"
    />
  </component>
</template>

<style>
.mb-row {
  position: relative;
  display: flex;
  align-items: center;
  gap: 14px;
  inline-size: 100%;
  min-block-size: 52px;
  padding: 0 16px;
  border: 0;
  background: transparent;
  color: var(--ag-ink);
  font: inherit;
  text-align: start;
  text-decoration: none;
  cursor: pointer;
}
div.mb-row {
  cursor: default;
}
.mb-row + .mb-row::before {
  content: '';
  position: absolute;
  inset-block-start: 0;
  inset-inline: 51px 0;
  block-size: 1px;
  background: var(--ag-line);
}
.mb-row:active {
  background: var(--ag-sunk);
}
.mb-row__icon,
.mb-row__chevron {
  flex: none;
  color: var(--ag-mut);
}
.mb-row__label {
  flex: 1;
  min-inline-size: 0;
  font-size: 15px;
  font-weight: 600;
}
.mb-row__value {
  font-size: 13px;
  color: var(--ag-mut);
}
.mb-row.is-danger,
.mb-row.is-danger .mb-row__icon {
  color: var(--ag-error);
}
</style>
