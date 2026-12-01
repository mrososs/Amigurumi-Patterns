<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgChip, AgSegmented, type SegmentedOption } from '@amigurumi/ui';
import type { CompletedFilter, NotebookSort, NotebookView } from '../lib/model.ts';

/**
 * Active / Archived switch, the Open / Completed filter and the sort order. The segmented control and the select are
 * native form controls, so they work with a keyboard and a screen reader without extra code.
 */
const view = defineModel<NotebookView>('view', { required: true });
const completed = defineModel<CompletedFilter>('completed', { required: true });
const sort = defineModel<NotebookSort>('sort', { required: true });
const { t } = useI18n();

const viewOptions = computed<SegmentedOption<NotebookView>[]>(() => [
  { value: 'active', label: t('notebook.views.active') },
  { value: 'archived', label: t('notebook.views.archived') },
]);
const statusOptions: CompletedFilter[] = ['all', 'open', 'done'];
const sortOptions: NotebookSort[] = ['updated', 'created', 'due'];
</script>

<template>
  <div class="nb-controls">
    <AgSegmented v-model="view" :options="viewOptions" :label="t('notebook.views.label')" />
    <div class="nb-controls__row">
      <div class="nb-controls__status" role="group" :aria-label="t('notebook.filters.label')">
        <AgChip
          v-for="status in statusOptions"
          :key="status"
          :selected="completed === status"
          :data-testid="`status-${status}`"
          @click="completed = status"
        >
          {{ t(`notebook.filters.${status === 'done' ? 'completed' : status}`) }}
        </AgChip>
      </div>
      <label class="nb-controls__sort">
        <span class="mb-sr-only">{{ t('notebook.sort.label') }}</span>
        <select v-model="sort" class="nb-controls__select" data-testid="sort-select">
          <option v-for="option in sortOptions" :key="option" :value="option">
            {{ t(`notebook.sort.${option}`) }}
          </option>
        </select>
      </label>
    </div>
  </div>
</template>

<style scoped>
.nb-controls {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-3);
}
.nb-controls__row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--ag-space-2);
}
.nb-controls__status {
  display: flex;
  gap: 8px;
}
.nb-controls__status :deep(.ag-chip) {
  min-block-size: 40px;
}
.nb-controls__status :deep(.ag-chip.is-selected) {
  background: var(--ag-ink);
  border-color: var(--ag-ink);
  color: var(--ag-bg);
}
.nb-controls__select {
  min-block-size: var(--ag-target);
  max-inline-size: 100%;
  padding-inline: 12px;
  border: 1.5px solid var(--ag-line2);
  border-radius: var(--ag-radius-md);
  background: var(--ag-surf);
  color: var(--ag-ink);
  font-family: var(--ag-font-ui);
  font-size: 14px;
  font-weight: 600;
}
.nb-controls__select:focus-visible {
  outline: 3px solid var(--ag-pri);
  outline-offset: 2px;
}
</style>
