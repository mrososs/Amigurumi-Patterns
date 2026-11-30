<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { AgSkeleton } from '@amigurumi/ui';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import SampleBadge from '../../../shared/ui/SampleBadge.vue';

export interface PopularRow {
  id: string;
  title: string;
  count: number;
}

const props = defineProps<{ rows: readonly PopularRow[]; loading: boolean; sample: boolean }>();
const { t } = useI18n();
const fmt = useFormat();

const max = computed(() => Math.max(1, ...props.rows.map((r) => r.count)));
const width = (count: number) => `${Math.round((count / max.value) * 100)}%`;
</script>

<template>
  <section class="adm-card" aria-labelledby="popular-title">
    <div class="adm-card__head">
      <h2 id="popular-title" class="adm-card__title">
        {{ t('adminMisc.overview.popular.title') }}
      </h2>
      <SampleBadge v-if="sample" />
    </div>
    <ul v-if="loading" class="adm-list" aria-hidden="true">
      <li v-for="n in 4" :key="n" class="adm-list__item"><AgSkeleton height="34px" /></li>
    </ul>
    <p v-else-if="rows.length === 0" class="adm-muted">
      {{ t('adminMisc.overview.popular.empty') }}
    </p>
    <ol v-else class="adm-list">
      <li v-for="(row, index) in rows" :key="row.id" class="adm-list__item">
        <span class="rank">{{ fmt.number(index + 1) }}</span>
        <div class="grow">
          <div class="title">{{ row.title }}</div>
          <div class="bar" aria-hidden="true">
            <div class="bar__fill" :style="{ inlineSize: width(row.count) }" />
          </div>
        </div>
        <b class="count">{{ fmt.number(row.count) }}</b>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.rank {
  inline-size: 18px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-mut);
}
.grow {
  flex: 1;
  min-inline-size: 0;
}
.title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 700;
}
.bar {
  block-size: 5px;
  margin-block-start: 6px;
  border-radius: 5px;
  background: var(--ag-line);
  overflow: hidden;
}
.bar__fill {
  block-size: 100%;
  border-radius: 5px;
  background: var(--ag-pri);
}
.count {
  min-inline-size: 52px;
  font-size: 13.5px;
  text-align: end;
}
ol {
  list-style: none;
  margin: 0;
  padding: 0;
}
</style>
