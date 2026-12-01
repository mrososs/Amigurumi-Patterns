<script setup lang="ts">
import type { Component } from 'vue';
import { useI18n } from 'vue-i18n';
import { ListChecks, NotebookPen, ShoppingBasket, Truck } from '@lucide/vue';
import type { NotebookNoteType } from '@amigurumi/contracts';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import BottomSheet from '../../reader/components/BottomSheet.vue';
import { NOTE_TYPES } from '../lib/model.ts';

/** What the "+" button opens: choose Note, Checklist, Delivery or Shopping list. */
defineProps<{ open: boolean }>();
const emit = defineEmits<{ choose: [type: NotebookNoteType]; close: [] }>();
const { t } = useI18n();

const ICONS: Record<NotebookNoteType, Component> = {
  note: NotebookPen,
  checklist: ListChecks,
  delivery: Truck,
  shopping: ShoppingBasket,
};
</script>

<template>
  <BottomSheet
    :open="open"
    :title="t('notebook.chooser.title')"
    :initial="0.6"
    @close="emit('close')"
  >
    <ul v-if="open" class="nb-chooser" data-testid="type-chooser">
      <li v-for="type in NOTE_TYPES" :key="type">
        <button
          type="button"
          class="nb-chooser__item"
          :data-testid="`choose-${type}`"
          @click="emit('choose', type)"
        >
          <span class="nb-chooser__icon" aria-hidden="true">
            <component :is="ICONS[type]" :size="iconSizes.large" :stroke-width="ICON_STROKE" />
          </span>
          <span class="nb-chooser__text">
            <span class="nb-chooser__name">{{ t(`notebook.types.${type}`) }}</span>
            <span class="nb-chooser__hint">{{ t(`notebook.chooser.${type}`) }}</span>
          </span>
        </button>
      </li>
    </ul>
  </BottomSheet>
</template>

<style scoped>
.nb-chooser {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-2);
  margin: var(--ag-space-3) 0 0;
  padding: 0;
  list-style: none;
}
.nb-chooser__item {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  inline-size: 100%;
  min-block-size: 64px;
  padding: 8px 14px;
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  text-align: start;
  cursor: pointer;
}
.nb-chooser__item:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
.nb-chooser__icon {
  display: inline-flex;
  flex: none;
  align-items: center;
  justify-content: center;
  inline-size: 44px;
  block-size: 44px;
  border-radius: var(--ag-radius-pill);
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.nb-chooser__text {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.nb-chooser__name {
  font-size: 15px;
  font-weight: 700;
}
.nb-chooser__hint {
  color: var(--ag-mut);
  font-size: 12.5px;
  line-height: 1.45;
}
</style>
