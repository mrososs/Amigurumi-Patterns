<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ChartColumn, CircleCheckBig, Eye, UserPlus, Users } from '@lucide/vue';
import { isApiClientError } from '@amigurumi/api-client';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import FilterSelect, { type FilterOption } from '../../../shared/ui/FilterSelect.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import StatCard from '../../../shared/ui/StatCard.vue';
import { RANGES, rangeKey, useAnalytics } from '../composables/useAnalytics.ts';
import AnalyticsCharts from '../components/AnalyticsCharts.vue';
import SampleNotice from '../components/SampleNotice.vue';
import TopPatternsTable from '../components/TopPatternsTable.vue';

const { t } = useI18n();
const fmt = useFormat();
const { range, overview } = useAnalytics();

const data = computed(() => overview.data.value);
const loading = computed(() => overview.isPending.value);
const forbidden = computed(
  () => isApiClientError(overview.error.value) && overview.error.value.code === 'forbidden',
);
const failed = computed(() => overview.isError.value && !data.value);

const rangeOptions = computed<FilterOption[]>(() =>
  RANGES.map((r) => ({ value: r, label: t(`adminMisc.analytics.range.${rangeKey(r)}`) })),
);
const rangeText = computed(() => t(`adminMisc.analytics.range.${rangeKey(range.value)}`));
const noActivity = computed(() => {
  const totals = data.value?.totals;
  return (
    totals !== undefined &&
    totals.patternOpens === 0 &&
    totals.completions === 0 &&
    totals.activeUsers === 0 &&
    totals.newUsers === 0
  );
});
const sample = computed(() => data.value?.isSampleData === true);

function setRange(value: string) {
  const next = RANGES.find((r) => r === value);
  if (next) range.value = next;
}

const cards = computed(() => {
  const totals = data.value?.totals;
  return [
    { key: 'opens', icon: Eye, value: totals ? fmt.compact(totals.patternOpens) : '' },
    { key: 'active', icon: Users, value: totals ? fmt.number(totals.activeUsers) : '' },
    {
      key: 'completion',
      icon: CircleCheckBig,
      value: totals ? fmt.percent(totals.averageCompletionRate) : '',
    },
    { key: 'newUsers', icon: UserPlus, value: totals ? fmt.number(totals.newUsers) : '' },
  ];
});
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.analytics.title')"
      :subtitle="t('adminMisc.analytics.subtitle')"
    >
      <FilterSelect
        :label="t('adminMisc.analytics.range.label')"
        :options="rangeOptions"
        :model-value="range"
        @update:model-value="setRange"
      />
    </PageHeader>

    <SampleNotice v-if="sample" />

    <ErrorState
      v-if="forbidden"
      :error="overview.error.value"
      :title="t('adminMisc.analytics.forbidden')"
      @retry="overview.refetch()"
    />
    <ErrorState v-else-if="failed" :error="overview.error.value" @retry="overview.refetch()" />
    <template v-else>
      <div class="stats">
        <StatCard
          v-for="card in cards"
          :key="card.key"
          :label="t(`adminMisc.analytics.stats.${card.key}`)"
          :value="card.value"
          :icon="card.icon"
          :loading="loading"
          :note="rangeText"
          :sample="sample"
        />
      </div>
      <p
        v-if="noActivity"
        class="adm-banner adm-banner--info"
        role="note"
        data-testid="no-activity"
      >
        {{ t('adminMisc.analytics.noActivity') }}
      </p>
      <template v-if="data">
        <AnalyticsCharts :data="data" />
        <TopPatternsTable :rows="data.topPatterns" :sample="sample" />
      </template>
      <p class="adm-muted note">
        <ChartColumn class="note__icon" :size="16" aria-hidden="true" />
        {{ t('adminMisc.analytics.privacy') }}
      </p>
    </template>
  </section>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
  gap: 14px;
}
.note {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0;
  font-size: 12.5px;
}
.note__icon {
  flex: none;
}
</style>
