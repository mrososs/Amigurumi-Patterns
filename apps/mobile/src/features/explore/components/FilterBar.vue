<script setup lang="ts">
import { ArrowUpDown, SlidersHorizontal, X } from '@lucide/vue';
import { AgChip } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { isDefaultFilters, type PatternFilters } from '../composables/filters.ts';

/** Chip row under the search field / category photo: the filter button, current sort and active filters. */
const props = defineProps<{ filters: PatternFilters }>();
const emit = defineEmits<{ open: []; clearDifficulty: [] }>();
const { t } = useLocale();
</script>

<template>
  <div class="mb-filterbar mb-chips" role="group" :aria-label="t('explore.filters.title')">
    <AgChip
      :selected="!isDefaultFilters(props.filters)"
      data-testid="filters-open"
      @click="emit('open')"
    >
      <SlidersHorizontal :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{ t('explore.filters.open') }}
    </AgChip>
    <AgChip tone="soft" @click="emit('open')">
      <ArrowUpDown :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
      {{
        t('explore.filters.sortLabel', { value: t(`explore.filters.sort.${props.filters.sort}`) })
      }}
    </AgChip>
    <AgChip
      v-if="props.filters.difficulty"
      tone="soft"
      selected
      :aria-label="`${t(`difficulty.${props.filters.difficulty}`)}, ${t('actions.clear')}`"
      @click="emit('clearDifficulty')"
    >
      {{ t(`difficulty.${props.filters.difficulty}`) }}
      <X :size="iconSizes.inline" :stroke-width="ICON_STROKE" aria-hidden="true" />
    </AgChip>
  </div>
</template>

<style>
.mb-filterbar {
  display: flex;
  gap: var(--ag-space-2);
  padding-inline: var(--ag-page-margin);
  overflow-x: auto;
  scrollbar-width: none;
}
.mb-filterbar::-webkit-scrollbar {
  display: none;
}
.mb-filterbar .ag-chip {
  flex: none;
}
</style>
