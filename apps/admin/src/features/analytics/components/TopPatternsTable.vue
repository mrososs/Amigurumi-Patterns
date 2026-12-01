<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AnalyticsOverview } from '@amigurumi/contracts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import DataTable from '../../../shared/ui/DataTable.vue';
import SampleBadge from '../../../shared/ui/SampleBadge.vue';
import { col } from '../../../shared/ui/table.ts';
import { completionRate } from '../composables/useAnalytics.ts';

type Row = AnalyticsOverview['topPatterns'][number];

defineProps<{ rows: readonly Row[]; sample: boolean }>();
const { t } = useI18n();
const fmt = useFormat();

const columns = computed(() => [
  col<Row>('title', t('adminMisc.analytics.top.pattern'), { rowHeader: true }),
  col<Row>('opens', t('adminMisc.analytics.top.opens'), { end: true }),
  col<Row>('completions', t('adminMisc.analytics.top.completions'), { end: true }),
  col<Row>('rate', t('adminMisc.analytics.top.rate'), { end: true }),
]);
</script>

<template>
  <section class="adm-card" aria-labelledby="top-title">
    <div class="adm-card__head">
      <h2 id="top-title" class="adm-card__title">{{ t('adminMisc.analytics.top.title') }}</h2>
      <SampleBadge v-if="sample" />
    </div>
    <DataTable
      :columns="columns"
      :data="rows"
      :loading="false"
      :caption="t('adminMisc.analytics.top.title')"
      :get-row-id="(row: Row) => row.patternId"
    >
      <template #cell-title="{ row }"
        ><span class="adm-cell-strong">{{ row.title }}</span></template
      >
      <template #cell-opens="{ row }">{{ fmt.number(row.opens) }}</template>
      <template #cell-completions="{ row }">{{ fmt.number(row.completions) }}</template>
      <template #cell-rate="{ row }">{{
        fmt.percent(completionRate(row.opens, row.completions))
      }}</template>
      <template #empty
        ><p class="adm-muted empty">{{ t('adminMisc.analytics.top.empty') }}</p></template
      >
    </DataTable>
  </section>
</template>

<style scoped>
.empty {
  margin: 0;
  padding: var(--ag-space-5);
}
</style>
