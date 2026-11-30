<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, SearchX } from '@lucide/vue';
import { AgButton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import EmptyState from '../../../shared/components/EmptyState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import SearchField from '../../../shared/components/SearchField.vue';
import { useAdPlacements } from '../../../shared/components/useAdPlacements.ts';
import { useBack } from '../../../shared/components/useBack.ts';
import { useCategoryIndex } from '../../../shared/components/useCategoryIndex.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSavedPatterns } from '../../../shared/components/useSavedPatterns.ts';
import FilterBar from '../components/FilterBar.vue';
import FilterSheet from '../components/FilterSheet.vue';
import PatternList from '../components/PatternList.vue';
import {
  DEFAULT_FILTERS,
  applyClientFilters,
  isDefaultFilters,
  type PatternFilters,
} from '../composables/filters.ts';
import { useSearchNavigation } from '../composables/useSearchNavigation.ts';
import { useSearchPatterns } from '../composables/usePagedPatterns.ts';
import { useRouter } from 'vue-router';

const { t, n, locale } = useLocale();
const route = useRoute();
const router = useRouter();
const goBack = useBack('/tabs/explore');
const search = useSearchNavigation();
const index = useCategoryIndex();
const { forSlot } = useAdPlacements();
const { isSaved, toggle } = useSavedPatterns();

const routeWord = computed(() => {
  const raw = route.query.q;
  const value = Array.isArray(raw) ? raw[0] : raw;
  return typeof value === 'string' ? value : '';
});
const word = ref(routeWord.value);
watch(routeWord, (value) => {
  word.value = value;
});

const results = useSearchPatterns(routeWord, locale);
const filters = ref<PatternFilters>({ ...DEFAULT_FILTERS });
const sheetOpen = ref(false);
const shown = computed(() => applyClientFilters(results.items.value, filters.value, locale.value));
const count = computed(() =>
  isDefaultFilters(filters.value) ? results.total.value : shown.value.length,
);
const ad = computed(() => forSlot('explore-grid'));
const loadingFirst = computed(() => results.enabled.value && results.query.isPending.value);
const loadingMore = computed(
  () => results.query.isFetching.value && results.items.value.length > 0,
);

function applyFilters(next: PatternFilters): void {
  filters.value = next;
  sheetOpen.value = false;
}
</script>

<template>
  <ion-page>
    <ion-content>
      <div class="mb-results__search">
        <button type="button" class="mb-icon-btn" :aria-label="t('actions.back')" @click="goBack">
          <ArrowLeft
            class="mb-flip"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
        <SearchField
          v-model="word"
          class="mb-results__field"
          @submit="search(word, true)"
          @clear="router.replace({ path: '/search' })"
        />
      </div>
      <OfflineBanner />

      <template v-if="routeWord">
        <div class="mb-results__filters">
          <FilterBar
            :filters="filters"
            @open="sheetOpen = true"
            @clear-difficulty="filters = { ...filters, difficulty: null }"
          />
        </div>
        <p
          v-if="!loadingFirst && !results.query.isError.value"
          class="mb-results__count"
          aria-live="polite"
          data-testid="results-count"
        >
          {{ t('explore.results.count', { q: routeWord, n: n(count) }, count) }}
        </p>
        <PatternList
          :patterns="shown"
          :loading="loadingFirst"
          :loading-more="loadingMore"
          :error="results.query.error.value"
          :has-more="results.hasMore.value"
          :category-name="index.nameOf"
          :is-saved="isSaved"
          :ad="ad"
          @retry="results.query.refetch()"
          @load-more="results.loadMore()"
          @toggle-save="toggle"
        >
          <template #empty>
            <EmptyState
              :title="t('explore.results.emptyTitle', { q: routeWord })"
              :body="t('explore.results.emptyBody')"
              :icon="SearchX"
            >
              <AgButton variant="secondary" @click="router.replace('/tabs/explore')">
                {{ t('explore.results.browse') }}
              </AgButton>
            </EmptyState>
          </template>
        </PatternList>
      </template>
      <EmptyState v-else :title="t('explore.results.prompt')" :icon="SearchX" />

      <FilterSheet
        :open="sheetOpen"
        :filters="filters"
        client-side
        @close="sheetOpen = false"
        @apply="applyFilters"
      />
    </ion-content>
  </ion-page>
</template>

<style>
.mb-results__search {
  display: flex;
  align-items: center;
  gap: 4px;
  margin: 6px var(--ag-space-2) 0 var(--ag-space-2);
  padding-inline-end: var(--ag-space-3);
}
.mb-results__field {
  flex: 1;
  min-inline-size: 0;
}
.mb-results__filters {
  margin-block-start: 12px;
}
.mb-results__count {
  margin: 14px var(--ag-page-margin) 10px;
  font-size: 13px;
  color: var(--ag-mut);
}
</style>
