<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import type { ChartConfiguration } from 'chart.js';
import { ensureChartsRegistered, tokenColor } from './registry.ts';
import { useFormat } from '../composables/useFormat.ts';

export interface ChartSeries {
  label: string;
  data: readonly number[];
  /** Design token holding the series colour, e.g. `--ag-pri`. */
  token: string;
}

const props = withDefaults(
  defineProps<{
    type: 'line' | 'doughnut';
    labels: readonly string[];
    series: readonly ChartSeries[];
    /** Accessible name of the chart image. */
    chartLabel: string;
    height?: number;
    /** Formats a data value inside the fallback table. Defaults to a localised number. */
    format?: (value: number) => string;
    /** Header of the first column of the fallback table (defaults to "Date"). */
    rowHeader?: string;
  }>(),
  { height: 240, format: undefined, rowHeader: undefined },
);

const { t } = useI18n();
const fmt = useFormat();
const canvas = ref<HTMLCanvasElement | null>(null);
let chart: { destroy: () => void } | null = null;

const formatValue = (value: number) => (props.format ?? fmt.number)(value);

function config(): ChartConfiguration<'line'> | ChartConfiguration<'doughnut'> {
  const ink = tokenColor('--ag-ink2', '#5e4a47');
  const grid = tokenColor('--ag-line', '#eadfd6');
  const surface = tokenColor('--ag-surf', '#ffffff');

  if (props.type === 'doughnut') {
    const only = props.series[0];
    return {
      type: 'doughnut',
      data: {
        labels: [...props.labels],
        datasets: [
          {
            data: only ? [...only.data] : [],
            backgroundColor: props.labels.map((_, i) =>
              tokenColor(i === 0 ? '--ag-pri' : '--ag-sage-t'),
            ),
            borderColor: surface,
            borderWidth: 3,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        cutout: '66%',
        plugins: { legend: { display: false } },
      },
    };
  }

  return {
    type: 'line',
    data: {
      labels: [...props.labels],
      datasets: props.series.map((s) => {
        const color = tokenColor(s.token);
        return {
          label: s.label,
          data: [...s.data],
          borderColor: color,
          backgroundColor: color,
          pointRadius: 0,
          pointHoverRadius: 4,
          borderWidth: 2.5,
          tension: 0.35,
        };
      }),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: 'index', intersect: false },
      plugins: { legend: { display: false } },
      scales: {
        x: { grid: { display: false }, ticks: { color: ink, maxTicksLimit: 8 } },
        y: { beginAtZero: true, grid: { color: grid }, ticks: { color: ink, maxTicksLimit: 5 } },
      },
    },
  };
}

/** Without a 2D context (non-browser test environments) the table fallback below still carries the data. */
function contextOf(el: HTMLCanvasElement): CanvasRenderingContext2D | null {
  if (typeof el.getContext !== 'function') return null;
  try {
    return el.getContext('2d');
  } catch {
    return null;
  }
}

function draw() {
  const el = canvas.value;
  const context = el ? contextOf(el) : null;
  if (!context) return;
  chart?.destroy();
  const ChartCtor = ensureChartsRegistered();
  const cfg = config();
  chart = cfg.type === 'doughnut' ? new ChartCtor(context, cfg) : new ChartCtor(context, cfg);
}

onMounted(draw);
watch(() => [props.labels, props.series, props.type], draw, { deep: true });
onBeforeUnmount(() => {
  chart?.destroy();
  chart = null;
});

const rows = computed(() =>
  props.labels.map((label, index) => ({
    label,
    values: props.series.map((s) => s.data[index] ?? 0),
  })),
);
</script>

<template>
  <figure class="chart">
    <div class="chart__box" :style="{ blockSize: `${height}px` }">
      <canvas ref="canvas" role="img" :aria-label="chartLabel" />
    </div>
    <details class="chart__details">
      <summary>{{ t('adminShell.chart.tableFallback') }}</summary>
      <div class="chart__scroll">
        <table class="adm-table chart__table">
          <caption class="sr-only">
            {{
              chartLabel
            }}
          </caption>
          <thead>
            <tr>
              <th scope="col">{{ rowHeader ?? t('adminShell.chart.date') }}</th>
              <th v-for="s in series" :key="s.label" scope="col">{{ s.label }}</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in rows" :key="row.label">
              <th scope="row">{{ row.label }}</th>
              <td v-for="(value, i) in row.values" :key="i">{{ formatValue(value) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </details>
  </figure>
</template>

<style scoped>
.chart {
  margin: 0;
  min-inline-size: 0;
}
.chart__box {
  position: relative;
  inline-size: 100%;
}
.chart__details {
  margin-block-start: var(--ag-space-2);
  font-size: 12.5px;
  color: var(--ag-mut);
}
.chart__details summary {
  cursor: pointer;
  font-weight: 600;
}
.chart__scroll {
  max-block-size: 240px;
  overflow: auto;
  margin-block-start: var(--ag-space-2);
  border: 1px solid var(--ag-line);
  border-radius: var(--ag-radius-md);
}
.chart__table th,
.chart__table td {
  padding: 6px 10px;
}
</style>
