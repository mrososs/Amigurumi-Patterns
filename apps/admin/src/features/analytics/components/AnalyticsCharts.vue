<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AnalyticsOverview } from '@amigurumi/contracts';
import ChartCanvas, { type ChartSeries } from '../../../shared/charts/ChartCanvas.vue';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import SampleBadge from '../../../shared/ui/SampleBadge.vue';
import { rangeKey } from '../composables/useAnalytics.ts';

const props = defineProps<{ data: AnalyticsOverview }>();
const { t } = useI18n();
const fmt = useFormat();

const labels = computed(() => props.data.daily.map((d) => fmt.shortDate(d.date)));
const series = computed<ChartSeries[]>(() => [
  {
    label: t('adminMisc.analytics.daily.opens'),
    data: props.data.daily.map((d) => d.patternOpens),
    token: '--ag-pri',
  },
  {
    label: t('adminMisc.analytics.daily.completions'),
    data: props.data.daily.map((d) => d.completions),
    token: '--ag-sage-t',
  },
  {
    label: t('adminMisc.analytics.daily.active'),
    data: props.data.daily.map((d) => d.activeUsers),
    token: '--ag-info',
  },
]);

const langLabels = computed(() => [
  t('adminMisc.analytics.language.ar'),
  t('adminMisc.analytics.language.en'),
]);
const langSeries = computed(() => [
  {
    label: t('adminMisc.analytics.language.title'),
    data: [props.data.languageSplit.ar, props.data.languageSplit.en],
    token: '--ag-pri',
  },
]);
const rangeText = computed(() => t(`adminMisc.analytics.range.${rangeKey(props.data.range)}`));
</script>

<template>
  <div class="charts">
    <section class="adm-card" aria-labelledby="daily-title">
      <div class="adm-card__head">
        <div>
          <h2 id="daily-title" class="adm-card__title">
            {{ t('adminMisc.analytics.daily.title') }}
          </h2>
          <p class="adm-card__sub">
            {{ t('adminMisc.analytics.daily.subtitle', { range: rangeText }) }}
          </p>
        </div>
        <SampleBadge v-if="data.isSampleData" />
      </div>
      <ChartCanvas
        type="line"
        :labels="labels"
        :series="series"
        :chart-label="t('adminMisc.analytics.daily.alt')"
      />
      <ul class="legend">
        <li v-for="s in series" :key="s.label">
          <i class="legend__swatch" :style="{ background: `var(${s.token})` }" />{{ s.label }}
        </li>
      </ul>
    </section>

    <section class="adm-card" aria-labelledby="split-title">
      <div class="adm-card__head">
        <h2 id="split-title" class="adm-card__title">
          {{ t('adminMisc.analytics.language.title') }}
        </h2>
        <SampleBadge v-if="data.isSampleData" />
      </div>
      <div class="split">
        <div class="split__chart">
          <ChartCanvas
            type="doughnut"
            :labels="langLabels"
            :series="langSeries"
            :height="160"
            :chart-label="t('adminMisc.analytics.language.alt')"
            :row-header="t('adminMisc.analytics.language.title')"
            :format="fmt.percent"
          />
        </div>
        <ul class="split__legend">
          <li>
            <i class="dot dot--ar" /><b>{{ fmt.percent(data.languageSplit.ar) }}</b>
            {{ langLabels[0] }}
          </li>
          <li>
            <i class="dot dot--en" /><b>{{ fmt.percent(data.languageSplit.en) }}</b>
            {{ langLabels[1] }}
          </li>
        </ul>
      </div>
    </section>
  </div>
</template>

<style scoped>
.charts {
  display: grid;
  grid-template-columns: minmax(0, 1.9fr) minmax(0, 1fr);
  gap: 18px;
}
.legend {
  display: flex;
  flex-wrap: wrap;
  gap: 18px;
  margin: 6px 0 0;
  padding: 0;
  list-style: none;
  font-size: 12.5px;
  color: var(--ag-ink2);
}
.legend li {
  display: flex;
  align-items: center;
  gap: 6px;
}
.legend__swatch {
  display: block;
  inline-size: 14px;
  block-size: 3px;
  border-radius: 2px;
}
.split {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 20px;
}
.split__chart {
  flex: 1;
  min-inline-size: 150px;
  max-inline-size: 220px;
}
.split__legend {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13.5px;
}
.split__legend li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.dot {
  display: block;
  inline-size: 12px;
  block-size: 12px;
  border-radius: 4px;
}
.dot--ar {
  background: var(--ag-pri);
}
.dot--en {
  background: var(--ag-sage-t);
}
@media (max-width: 1179px) {
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
