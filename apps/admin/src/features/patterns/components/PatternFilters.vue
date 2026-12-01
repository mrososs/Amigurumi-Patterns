<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import FilterSelect, { type FilterOption } from '../../../shared/ui/FilterSelect.vue';
import SearchField from '../../../shared/ui/SearchField.vue';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { STATUS_TABS, type PatternFilters, type PatternSortKey, type StatusTab } from '../types.ts';

const props = defineProps<{
  filters: PatternFilters;
  counts: Record<StatusTab, number | null>;
  categories: readonly FilterOption[];
}>();

const emit = defineEmits<{
  'update:search': [value: string];
  'update:status': [value: StatusTab];
  'update:locale': [value: string];
  'update:category': [value: string];
  'update:sort': [value: PatternSortKey];
}>();

const { t } = useI18n();
const fmt = useFormat();

const languageOptions = computed<FilterOption[]>(() => [
  { value: '', label: t('adminShell.filter.all') },
  { value: 'ar', label: t('language.ar') },
  { value: 'en', label: t('language.en') },
]);
const categoryOptions = computed<FilterOption[]>(() => [
  { value: '', label: t('adminShell.filter.all') },
  ...props.categories,
]);
const sortOptions = computed<FilterOption[]>(() => [
  { value: 'updated', label: t('adminPatterns.sort.updated') },
  { value: 'title', label: t('adminPatterns.sort.title') },
  { value: 'views', label: t('adminPatterns.sort.views') },
]);

function tabLabel(tab: StatusTab): string {
  return tab === 'all' ? t('adminPatterns.tabs.all') : t(`adminShell.status.${tab}`);
}
</script>

<template>
  <div class="adm-stack">
    <div class="adm-tabs" role="group" :aria-label="t('adminPatterns.tabs.label')">
      <button
        v-for="tab in STATUS_TABS"
        :key="tab"
        type="button"
        class="adm-tab"
        :class="{ 'is-active': filters.status === tab }"
        :aria-pressed="filters.status === tab"
        @click="emit('update:status', tab)"
      >
        {{ tabLabel(tab) }}
        <span v-if="counts[tab] !== null">{{ fmt.number(counts[tab] ?? 0) }}</span>
      </button>
    </div>

    <div class="adm-filters">
      <SearchField
        :model-value="filters.search"
        :placeholder="t('adminPatterns.search.placeholder')"
        :label="t('adminPatterns.search.label')"
        @update:model-value="emit('update:search', $event)"
      />
      <FilterSelect
        :label="t('adminPatterns.filters.language')"
        :options="languageOptions"
        :model-value="filters.locale"
        @update:model-value="emit('update:locale', $event)"
      />
      <FilterSelect
        :label="t('adminPatterns.filters.category')"
        :options="categoryOptions"
        :model-value="filters.categoryId"
        @update:model-value="emit('update:category', $event)"
      />
      <span class="adm-filters__spacer" />
      <FilterSelect
        :label="t('adminPatterns.filters.sort')"
        :options="sortOptions"
        :model-value="filters.sort"
        @update:model-value="emit('update:sort', $event as PatternSortKey)"
      />
    </div>
  </div>
</template>
