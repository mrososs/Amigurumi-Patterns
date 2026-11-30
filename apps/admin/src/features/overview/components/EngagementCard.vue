<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AnalyticsOverview } from '@amigurumi/contracts';
import { AgSkeleton } from '@amigurumi/ui';
import ChartCanvas, { type ChartSeries } from '../../../shared/charts/ChartCanvas.vue';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import SampleBadge from '../../../shared/ui/SampleBadge.vue';

const props = defineProps<{
  analytics: AnalyticsOverview | undefined;
  loading: boolean;
  /** False for roles that may not read analytics. */
  allowed: boolean;
  rangeLabel: string;
}>();

const { t } = useI18n();
const fmt = useFormat();

const labels = computed(() => (props.analytics?.daily ?? []).map((d) => fmt.shortDate(d.date)));
const series = computed<ChartSeries[]>(() => [
  {
    label: t('adminMisc.overview.engagement.opened'),
    data: (props.analytics?.daily ?? []).map((d) => d.patternOpens),
    token: '--ag-pri',
  },
  {
    label: t('adminMisc.overview.engagement.completed'),
    data: (props.analytics?.daily ?? []).map((d) => d.completions),
    token: '--ag-sage-t',
  },
]);
</script>

<template>
  <section class="adm-card" :aria-labelledby="'eng-title'">
    <div class="adm-card__head">
      <div>
        <h2 id="eng-title" class="adm-card__title">
          {{ t('adminMisc.overview.engagement.title') }}
        </h2>
        <p class="adm-card__sub">
          {{ t('adminMisc.overview.engagement.subtitle', { range: rangeLabel }) }}
        </p>
      </div>
      <SampleBadge v-if="allowed && analytics?.isSampleData" />
    </div>

    <p v-if="!allowed" class="adm-muted">{{ t('adminMisc.overview.engagement.analystOnly') }}</p>
    <AgSkeleton v-else-if="loading" height="240px" />
    <template v-else-if="analytics">
      <ChartCanvas
        type="line"
        :labels="labels"
        :series="series"
        :chart-label="t('adminMisc.overview.engagement.alt')"
      />
      <ul class="legend">
        <li v-for="s in series" :key="s.label">
          <i class="legend__swatch" :style="{ background: `var(${s.token})` }" />{{ s.label }}
        </li>
      </ul>
    </template>
    <p v-else class="adm-muted">{{ t('adminMisc.overview.error') }}</p>
  </section>
</template>

<style scoped>
.legend {
  display: flex;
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
</style>
