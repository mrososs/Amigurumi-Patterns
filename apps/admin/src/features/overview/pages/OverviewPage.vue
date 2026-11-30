<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAdminSessionStore } from '../../../stores/session.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { OVERVIEW_RANGE, useOverviewData } from '../composables/useOverviewData.ts';
import FeaturedOnHome from '../components/FeaturedOnHome.vue';
import EngagementCard from '../components/EngagementCard.vue';
import LanguageCard from '../components/LanguageCard.vue';
import OverviewStats from '../components/OverviewStats.vue';
import PopularPatterns from '../components/PopularPatterns.vue';
import QuickActions from '../components/QuickActions.vue';
import RecentPublishing from '../components/RecentPublishing.vue';

const { t } = useI18n();
const session = useAdminSessionStore();
const data = useOverviewData();

const greeting = computed(() => {
  const hour = new Date().getHours();
  const part = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening';
  const first = session.admin?.displayName.split(' ')[0] ?? '';
  return t(`adminMisc.overview.greeting.${part}`, { name: first });
});

const rangeLabel = computed(() => t(`adminMisc.analytics.range.d${OVERVIEW_RANGE.slice(0, -1)}`));
const opens = computed(() =>
  data.canSeeAnalytics ? (data.analytics.data.value?.totals.patternOpens ?? 0) : null,
);
</script>

<template>
  <section class="adm-page">
    <PageHeader :title="greeting" :subtitle="t('adminMisc.overview.subtitle')" />

    <ErrorState
      v-if="data.loadFailed.value"
      :error="data.recent.error.value"
      @retry="data.retry()"
    />
    <QuickActions :can-edit="session.canEdit" />

    <OverviewStats
      :counts="data.counts.value"
      :readers="data.readers.data.value?.total ?? null"
      :opens="opens"
      :opens-sample="data.analytics.data.value?.isSampleData === true"
      :range="rangeLabel"
    />

    <div class="two">
      <EngagementCard
        :analytics="data.analytics.data.value"
        :loading="data.analytics.isPending.value"
        :allowed="data.canSeeAnalytics"
        :range-label="rangeLabel"
      />
      <LanguageCard
        :ar="data.languageCounts.value.ar"
        :en="data.languageCounts.value.en"
        :loading="data.languageCounts.value.loading"
      />
    </div>

    <div class="even">
      <RecentPublishing
        :rows="data.recent.data.value?.items ?? []"
        :loading="data.recent.isPending.value"
      />
      <PopularPatterns
        :rows="data.popular.value"
        :loading="data.popularLoading.value"
        :sample="data.popularIsSample.value"
      />
    </div>
    <FeaturedOnHome />
  </section>
</template>

<style scoped>
.two {
  display: grid;
  grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr);
  gap: 18px;
}
.even {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 18px;
}
@media (max-width: 1179px) {
  .two,
  .even {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
