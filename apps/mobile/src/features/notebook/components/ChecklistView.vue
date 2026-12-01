<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { Square, SquareCheck } from '@lucide/vue';
import type { ChecklistItem } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';

/**
 * The items of a checklist or shopping list on the details screen. Each row is a 48px checkbox: ticking it is an
 * optimistic change (the screen updates at once, the server follows, a failure keeps it as "not saved yet").
 */
defineProps<{ items: readonly ChecklistItem[] }>();
const emit = defineEmits<{ toggle: [id: string] }>();
const { t } = useI18n();
</script>

<template>
  <ul v-if="items.length > 0" class="nb-check" data-testid="checklist">
    <li v-for="item in items" :key="item.id">
      <button
        type="button"
        class="nb-check__row"
        role="checkbox"
        :aria-checked="item.done"
        :class="{ 'is-done': item.done }"
        data-testid="check-item"
        @click="emit('toggle', item.id)"
      >
        <SquareCheck
          v-if="item.done"
          :size="iconSizes.default"
          :stroke-width="ICON_STROKE"
          aria-hidden="true"
        />
        <Square v-else :size="iconSizes.default" :stroke-width="ICON_STROKE" aria-hidden="true" />
        <span class="nb-check__text">{{ item.text }}</span>
        <span v-if="item.quantity" class="nb-check__qty">{{ item.quantity }}</span>
      </button>
    </li>
  </ul>
  <p v-else class="nb-check__empty">{{ t('notebook.detail.noItems') }}</p>
</template>

<style scoped>
.nb-check {
  display: flex;
  flex-direction: column;
  margin: 0;
  padding: 0;
  list-style: none;
}
.nb-check__row {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  inline-size: 100%;
  min-block-size: var(--ag-target);
  padding: 6px 4px;
  border: 0;
  border-block-end: 1px solid color-mix(in srgb, var(--ag-ink) 10%, transparent);
  background: transparent;
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 15.5px;
  text-align: start;
  cursor: pointer;
}
.nb-check__row:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: -3px;
}
.nb-check__row svg {
  flex: none;
  color: var(--ag-ink2);
}
.nb-check__row.is-done svg {
  color: var(--ag-success);
}
.nb-check__row.is-done .nb-check__text {
  color: var(--ag-ink2);
  text-decoration: line-through;
  text-decoration-thickness: 1px;
}
.nb-check__text {
  flex: 1;
  min-inline-size: 0;
  overflow-wrap: anywhere;
}
.nb-check__qty {
  flex: none;
  padding: 2px 10px;
  border-radius: var(--ag-radius-pill);
  background: color-mix(in srgb, var(--ag-surf) 70%, transparent);
  color: var(--ag-ink2);
  font-size: 12.5px;
  font-weight: 700;
}
.nb-check__empty {
  margin: 0;
  color: var(--ag-mut);
  font-size: 14px;
}
</style>
