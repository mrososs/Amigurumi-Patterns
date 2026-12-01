<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import {
  NOTEBOOK_CATEGORIES,
  type NotebookCategory,
  type NotebookSummary,
} from '@amigurumi/contracts';
import { formatNumber, type LocaleCode } from '@amigurumi/localization';
import { AgChip } from '@amigurumi/ui';

/**
 * The six predefined categories as filter chips with the number of active notes in each (from `getNotebookSummary`).
 * Tapping the selected chip, or "All", clears the filter.
 */
const props = defineProps<{
  selected: NotebookCategory | null;
  summary: NotebookSummary | undefined;
  locale: LocaleCode;
}>();
const emit = defineEmits<{ select: [category: NotebookCategory | null] }>();
const { t } = useI18n();

function count(category: NotebookCategory | null): string {
  if (!props.summary) return '';
  const n = category === null ? props.summary.active : props.summary.byCategory[category];
  return formatNumber(n, props.locale);
}
</script>

<template>
  <div class="nb-chips" role="group" :aria-label="t('notebook.categoriesLabel')">
    <AgChip :selected="selected === null" data-testid="category-all" @click="emit('select', null)">
      {{ t('notebook.categories.all') }}
      <span v-if="summary" class="nb-chips__count">{{ count(null) }}</span>
    </AgChip>
    <AgChip
      v-for="category in NOTEBOOK_CATEGORIES"
      :key="category"
      :selected="selected === category"
      :data-testid="`category-${category}`"
      @click="emit('select', selected === category ? null : category)"
    >
      {{ t(`notebook.categories.${category}`) }}
      <span v-if="summary" class="nb-chips__count">{{ count(category) }}</span>
    </AgChip>
  </div>
</template>

<style scoped>
.nb-chips {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding-block: 2px;
  scrollbar-width: none;
}
.nb-chips::-webkit-scrollbar {
  display: none;
}
.nb-chips :deep(.ag-chip) {
  flex: none;
  min-block-size: 40px;
}
.nb-chips :deep(.ag-chip.is-selected) {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.nb-chips__count {
  margin-inline-start: 6px;
  opacity: 0.75;
  font-weight: 700;
}
</style>
