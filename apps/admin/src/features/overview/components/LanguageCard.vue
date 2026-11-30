<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgSkeleton } from '@amigurumi/ui';
import ChartCanvas from '../../../shared/charts/ChartCanvas.vue';
import { useFormat } from '../../../shared/composables/useFormat.ts';

const props = defineProps<{ ar: number; en: number; loading: boolean }>();
const { t } = useI18n();
const fmt = useFormat();

const labels = computed(() => [
  t('adminMisc.overview.language.ar'),
  t('adminMisc.overview.language.en'),
]);
const series = computed(() => [
  { label: t('adminMisc.overview.language.title'), data: [props.ar, props.en], token: '--ag-pri' },
]);
</script>

<template>
  <section class="adm-card" aria-labelledby="lang-title">
    <div class="adm-card__head">
      <h2 id="lang-title" class="adm-card__title">{{ t('adminMisc.overview.language.title') }}</h2>
    </div>
    <AgSkeleton v-if="loading" height="150px" />
    <div v-else class="lang">
      <div class="lang__chart">
        <ChartCanvas
          type="doughnut"
          :labels="labels"
          :series="series"
          :height="150"
          :chart-label="t('adminMisc.overview.language.title')"
          :row-header="t('adminMisc.overview.language.title')"
        />
      </div>
      <ul class="lang__legend">
        <li>
          <i class="lang__dot lang__dot--ar" /><b>{{ fmt.number(ar) }}</b> {{ labels[0] }}
        </li>
        <li>
          <i class="lang__dot lang__dot--en" /><b>{{ fmt.number(en) }}</b> {{ labels[1] }}
        </li>
      </ul>
    </div>
  </section>
</template>

<style scoped>
.lang {
  display: flex;
  align-items: center;
  gap: 20px;
  flex-wrap: wrap;
}
.lang__chart {
  flex: 1;
  min-inline-size: 150px;
  max-inline-size: 220px;
}
.lang__legend {
  display: grid;
  gap: 12px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 13.5px;
}
.lang__legend li {
  display: flex;
  align-items: center;
  gap: 8px;
}
.lang__dot {
  display: block;
  inline-size: 12px;
  block-size: 12px;
  border-radius: 4px;
}
.lang__dot--ar {
  background: var(--ag-pri);
}
.lang__dot--en {
  background: var(--ag-sage-t);
}
</style>
