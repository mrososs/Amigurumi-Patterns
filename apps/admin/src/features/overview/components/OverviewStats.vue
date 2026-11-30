<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { BookOpen, CalendarClock, Eye, FilePenLine, Globe, Users } from '@lucide/vue';
import type { StatusCounts } from '../../../shared/composables/usePatternCounts.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import StatCard from '../../../shared/ui/StatCard.vue';

const props = defineProps<{
  counts: StatusCounts;
  readers: number | null;
  /** Pattern opens in the range, or null when the role cannot read analytics. */
  opens: number | null;
  opensSample: boolean;
  range: string;
}>();

const { t } = useI18n();
const fmt = useFormat();

const show = (value: number | null) => (value === null ? '' : fmt.number(value));
const cards = computed(() => [
  { key: 'total', icon: BookOpen, value: props.counts.all },
  { key: 'published', icon: Globe, value: props.counts.published },
  { key: 'drafts', icon: FilePenLine, value: props.counts.draft },
  { key: 'scheduled', icon: CalendarClock, value: props.counts.scheduled },
  { key: 'readers', icon: Users, value: props.readers },
]);
</script>

<template>
  <div class="stats">
    <StatCard
      v-for="card in cards"
      :key="card.key"
      :label="t(`adminMisc.overview.stats.${card.key}`)"
      :value="show(card.value)"
      :icon="card.icon"
      :loading="card.value === null"
    />
    <StatCard
      v-if="opens !== null"
      :label="t('adminMisc.overview.stats.opens')"
      :value="fmt.compact(opens)"
      :icon="Eye"
      :note="t('adminMisc.overview.statNote.range', { range: range })"
      :sample="opensSample"
    />
  </div>
</template>

<style scoped>
.stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: 14px;
}
</style>
