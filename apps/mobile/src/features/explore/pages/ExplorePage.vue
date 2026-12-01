<script setup lang="ts">
import { computed, ref } from 'vue';
import { IonContent, IonPage } from '@ionic/vue';
import { useApiQuery } from '@amigurumi/api-client';
import { AgSkeleton } from '@amigurumi/ui';
import CategoryTile from '../../../shared/components/CategoryTile.vue';
import ErrorState from '../../../shared/components/ErrorState.vue';
import OfflineBanner from '../../../shared/components/OfflineBanner.vue';
import PullRefresher from '../../../shared/components/PullRefresher.vue';
import SearchField from '../../../shared/components/SearchField.vue';
import SectionHeader from '../../../shared/components/SectionHeader.vue';
import { useBackClosable } from '../../../shared/components/useBackClosable.ts';
import { useCategoryIndex } from '../../../shared/components/useCategoryIndex.ts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import PopularSearches from '../components/PopularSearches.vue';
import RecentSearches from '../components/RecentSearches.vue';
import { useSearchNavigation } from '../composables/useSearchNavigation.ts';
import { useRecentSearchesStore } from '../stores/recentSearches.ts';

const { t, locale } = useLocale();
const index = useCategoryIndex({ deriveCovers: true });
const tags = useApiQuery('listTags');
const recent = useRecentSearchesStore();
const search = useSearchNavigation();

const word = ref('');
// Android Back first empties a typed search, then leaves (to Home).
useBackClosable(
  () => word.value !== '',
  () => {
    word.value = '';
  },
  { page: true },
);
const popular = computed(() =>
  [...(tags.data.value?.items ?? [])]
    .sort((a, b) => b.patternCount - a.patternCount)
    .slice(0, 8)
    .map((tag) => tag.name[locale.value]),
);

async function refresh(): Promise<void> {
  await Promise.all([index.query.refetch(), tags.refetch()]);
}
</script>

<template>
  <ion-page>
    <ion-content>
      <PullRefresher :refresh="refresh" />
      <div class="mb-explore__search">
        <SearchField v-model="word" class="mb-explore__field" @submit="search(word)" />
        <button type="button" class="mb-explore__go" @click="search(word)">
          {{ t('explore.search.submit') }}
        </button>
      </div>
      <OfflineBanner />

      <RecentSearches
        :items="recent.items"
        @search="search"
        @fill="word = $event"
        @clear="recent.clear()"
      />
      <PopularSearches :words="popular" @search="search" />

      <section class="mb-explore__browse" :aria-label="t('explore.browse')">
        <SectionHeader :title="t('explore.browse')" />
        <div
          v-if="index.query.isPending.value"
          class="mb-explore__grid"
          role="status"
          :aria-label="t('state.loading')"
        >
          <AgSkeleton v-for="i in 6" :key="i" height="92px" radius="14px" />
        </div>
        <ErrorState
          v-else-if="index.query.isError.value"
          :error="index.query.error.value"
          @retry="refresh"
        />
        <div v-else class="mb-explore__grid">
          <CategoryTile
            v-for="category in index.visibleCategories.value"
            :key="category.id"
            :category="category"
            :cover="index.coverOf(category.id)"
            @cover-failed="index.reportBroken"
          />
        </div>
      </section>
    </ion-content>
  </ion-page>
</template>

<style>
.mb-explore__search {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 6px var(--ag-page-margin) 0;
}
.mb-explore__field {
  flex: 1;
  min-inline-size: 0;
}
.mb-explore__go {
  min-block-size: var(--ag-target);
  padding: 0 4px;
  border: 0;
  background: transparent;
  color: var(--ag-pri-d);
  font: inherit;
  font-size: 14px;
  font-weight: 700;
  cursor: pointer;
}
.mb-explore__browse {
  margin-block: 18px var(--ag-space-6);
}
.mb-explore__grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 10px;
  margin: 10px var(--ag-page-margin) 0;
}
</style>
