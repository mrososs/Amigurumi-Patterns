<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { useRoute, useRouter } from 'vue-router';
import { ArrowLeft, Layers, SearchX } from '@lucide/vue';
import { AgButton, PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import EmptyState from '../../../shared/components/EmptyState.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import { coverProps } from '../../../shared/components/patternMedia.ts';
import { useAdPlacements } from '../../../shared/components/useAdPlacements.ts';
import { useBack } from '../../../shared/components/useBack.ts';
import { useCategoryIndex } from '../../../shared/components/useCategoryIndex.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useSavedPatterns } from '../../../shared/components/useSavedPatterns.ts';
import FilterBar from '../components/FilterBar.vue';
import FilterSheet from '../components/FilterSheet.vue';
import PatternList from '../components/PatternList.vue';
import { DEFAULT_FILTERS, isDefaultFilters, type PatternFilters } from '../composables/filters.ts';
import { useCategoryPatterns } from '../composables/usePagedPatterns.ts';

const { t, n, locale } = useLocale();
const route = useRoute();
const router = useRouter();
const goBack = useBack('/tabs/explore');
const categoryId = computed(() => String(route.params.id ?? ''));
const index = useCategoryIndex({ deriveCovers: () => [categoryId.value] });
const { forSlot } = useAdPlacements();
const { isSaved, toggle } = useSavedPatterns();

const category = computed(() => index.categories.value.find((c) => c.id === categoryId.value));
const name = computed(() => category.value?.name[locale.value] ?? '');
const description = computed(() => category.value?.description?.[locale.value] ?? '');
const coverMedia = computed(() => index.coverOf(categoryId.value));
const cover = computed(() => coverProps(coverMedia.value, locale.value, name.value));

const filters = ref<PatternFilters>({ ...DEFAULT_FILTERS });
const sheetOpen = ref(false);
const patterns = useCategoryPatterns(categoryId, filters, locale);
/** Header count: the language-specific total once loaded (the category itself counts every language). */
const count = computed(() =>
  patterns.query.isSuccess.value && isDefaultFilters(filters.value)
    ? patterns.total.value
    : (category.value?.patternCount ?? 0),
);
const ad = computed(() => forSlot('explore-grid'));
const loadingMore = computed(
  () => patterns.query.isFetching.value && patterns.items.value.length > 0,
);

function applyFilters(next: PatternFilters): void {
  filters.value = next;
  sheetOpen.value = false;
}
</script>

<template>
  <ion-page>
    <ion-content>
      <header class="mb-cat__hero">
        <PhotoImage
          :src="cover.src"
          :srcset="cover.srcset"
          sizes="100vw"
          :alt="cover.alt"
          ratio="auto"
          position="50% 38%"
          eager
          @fail="coverMedia && index.reportBroken(coverMedia.id)"
        />
        <span class="mb-cat__scrim" aria-hidden="true" />
        <button
          type="button"
          class="mb-cat__back mb-icon-btn"
          :aria-label="t('actions.back')"
          @click="goBack"
        >
          <ArrowLeft
            class="mb-flip"
            :size="iconSizes.default"
            :stroke-width="ICON_STROKE"
            aria-hidden="true"
          />
        </button>
        <div v-if="category" class="mb-cat__title">
          <h1>{{ name }}</h1>
          <p>
            {{ t('explore.category.count', { n: n(count) }, count) }}
            <template v-if="description"> · {{ description }}</template>
          </p>
        </div>
      </header>
      <OfflineBanner />

      <EmptyState
        v-if="index.query.isSuccess.value && !category"
        :title="t('explore.category.notFoundTitle')"
        :body="t('explore.category.notFoundBody')"
        :icon="Layers"
      >
        <AgButton variant="secondary" @click="router.replace('/tabs/explore')">
          {{ t('explore.back') }}
        </AgButton>
      </EmptyState>
      <ErrorState
        v-else-if="index.query.isError.value"
        :error="index.query.error.value"
        @retry="index.query.refetch()"
      />
      <template v-else>
        <div class="mb-cat__filters">
          <FilterBar
            :filters="filters"
            @open="sheetOpen = true"
            @clear-difficulty="filters = { ...filters, difficulty: null }"
          />
        </div>
        <div class="mb-cat__list">
          <PatternList
            :patterns="patterns.items.value"
            :loading="patterns.query.isPending.value"
            :loading-more="loadingMore"
            :error="patterns.query.error.value"
            :has-more="patterns.hasMore.value"
            :category-name="index.nameOf"
            :is-saved="isSaved"
            :ad="ad"
            @retry="patterns.query.refetch()"
            @load-more="patterns.loadMore()"
            @toggle-save="toggle"
          >
            <template #empty>
              <EmptyState
                :title="t('explore.category.emptyTitle')"
                :body="t('explore.category.emptyBody')"
                :icon="SearchX"
              />
            </template>
          </PatternList>
        </div>
      </template>

      <FilterSheet
        :open="sheetOpen"
        :filters="filters"
        @close="sheetOpen = false"
        @apply="applyFilters"
      />
    </ion-content>
  </ion-page>
</template>

<style>
.mb-cat__hero {
  position: relative;
  block-size: 210px;
  overflow: hidden;
  background: var(--ag-sunk);
}
.mb-cat__hero .ag-photo {
  block-size: 100%;
}
/* No cover picture: keep the yarn glyph in the upper half, clear of the title. */
.mb-cat__hero .ag-photo__missing {
  box-sizing: border-box;
  padding-block-end: 96px;
}
.mb-cat__scrim {
  position: absolute;
  inset: 0;
  background: linear-gradient(0deg, var(--ag-photo-scrim), transparent 70%);
}
.mb-cat__back {
  position: absolute;
  inset-block-start: 8px;
  inset-inline-start: 8px;
  background: color-mix(in srgb, var(--ag-surf) 94%, transparent);
}
.mb-cat__title {
  position: absolute;
  inset-inline: var(--ag-page-margin);
  inset-block-end: 16px;
  color: var(--ag-photo-label);
}
.mb-cat__title h1 {
  margin: 0;
  font-family: var(--ag-font-display);
  font-size: var(--ag-h1-size);
  font-weight: var(--ag-h1-weight);
  line-height: 1.2;
}
.mb-cat__title p {
  margin: 6px 0 0;
  font-size: 13.5px;
  opacity: 0.95;
}
.mb-cat__filters {
  margin-block-start: 14px;
}
.mb-cat__list {
  margin-block: 14px var(--ag-space-6);
}
</style>
