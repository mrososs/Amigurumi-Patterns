<script setup lang="ts">
import { ref, watch } from 'vue';
import { IonModal } from '@ionic/vue';
import { AgButton, AgChip } from '@amigurumi/ui';
import { useLocale } from '../../../shared/components/useLocale.ts';
import {
  DEFAULT_FILTERS,
  DIFFICULTIES,
  SORTS,
  type PatternFilters,
  type PatternSort,
} from '../composables/filters.ts';

/**
 * Bottom sheet (`ion-modal` with breakpoints) for difficulty and sort. Changes are only applied with the
 * button, so the list does not reload while the reader is still choosing.
 */
const props = defineProps<{
  open: boolean;
  filters: PatternFilters;
  /** Search results are narrowed in the app, not by the server; the sheet says so. */
  clientSide?: boolean;
}>();
const emit = defineEmits<{ close: []; apply: [filters: PatternFilters] }>();

const { t } = useLocale();
const draft = ref<PatternFilters>({ ...props.filters });
watch(
  () => [props.open, props.filters] as const,
  () => {
    draft.value = { ...props.filters };
  },
);

const sorts = (): readonly PatternSort[] =>
  props.clientSide ? SORTS.filter((s) => s !== 'popular') : SORTS;
</script>

<template>
  <ion-modal
    class="mb-sheet"
    :is-open="open"
    :initial-breakpoint="0.55"
    :breakpoints="[0, 0.55, 0.9]"
    @did-dismiss="emit('close')"
  >
    <div class="mb-filter" role="dialog" :aria-label="t('explore.filters.title')">
      <h2 class="mb-filter__title">{{ t('explore.filters.title') }}</h2>

      <section class="mb-filter__group">
        <h3 class="mb-filter__label">{{ t('explore.filters.difficulty') }}</h3>
        <div class="mb-filter__chips mb-chips">
          <AgChip
            :selected="draft.difficulty === null"
            @click="draft = { ...draft, difficulty: null }"
          >
            {{ t('explore.filters.any') }}
          </AgChip>
          <AgChip
            v-for="level in DIFFICULTIES"
            :key="level"
            :selected="draft.difficulty === level"
            @click="draft = { ...draft, difficulty: level }"
          >
            {{ t(`difficulty.${level}`) }}
          </AgChip>
        </div>
      </section>

      <section class="mb-filter__group">
        <h3 class="mb-filter__label">{{ t('explore.filters.sortBy') }}</h3>
        <div class="mb-filter__chips mb-chips">
          <AgChip
            v-for="sort in sorts()"
            :key="sort"
            :selected="draft.sort === sort"
            @click="draft = { ...draft, sort }"
          >
            {{ t(`explore.filters.sort.${sort}`) }}
          </AgChip>
        </div>
      </section>

      <p v-if="clientSide" class="mb-filter__note">{{ t('explore.filters.clientNote') }}</p>

      <div class="mb-filter__actions">
        <AgButton variant="ghost" @click="draft = { ...DEFAULT_FILTERS }">
          {{ t('explore.filters.reset') }}
        </AgButton>
        <AgButton block data-testid="filters-apply" @click="emit('apply', { ...draft })">
          {{ t('explore.filters.apply') }}
        </AgButton>
      </div>
    </div>
  </ion-modal>
</template>

<style>
.mb-filter {
  display: flex;
  flex-direction: column;
  gap: var(--ag-space-5);
  padding: var(--ag-space-5) var(--ag-page-margin) calc(var(--ag-space-6) + var(--ag-safe-bottom));
  color: var(--ag-ink);
}
.mb-filter__title {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h2-size);
  font-weight: var(--ag-h2-weight);
}
.mb-filter__label {
  margin: 0 0 var(--ag-space-3);
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-ink2);
}
.mb-filter__chips {
  display: flex;
  flex-wrap: wrap;
  gap: var(--ag-space-2);
}
.mb-filter__note {
  margin: 0;
  font-size: 12px;
  color: var(--ag-mut);
}
.mb-filter__actions {
  display: flex;
  align-items: center;
  gap: 10px;
}
.mb-filter__actions .ag-btn--block {
  flex: 1;
}
</style>
