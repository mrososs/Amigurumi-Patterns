<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { AgSkeleton } from '@amigurumi/ui';
import { useApiQuery } from '@amigurumi/api-client';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';

const { t } = useI18n();
const fmt = useFormat();

const settings = useApiQuery('adminGetSettings');
const published = useApiQuery('adminListPatterns', {
  query: { status: 'published', pageSize: 100, sort: 'title' },
});

const titles = computed(
  () => new Map((published.data.value?.items ?? []).map((p) => [p.id, p.title] as const)),
);
const rows = computed(() =>
  (settings.data.value?.featuredPatternIds ?? []).map((id) => ({
    id,
    title: titles.value.get(id) ?? t('adminMisc.overview.featured.unavailable'),
  })),
);
const failed = computed(() => settings.isError.value && !settings.data.value);
</script>

<template>
  <section class="adm-card" aria-labelledby="featured-home-title">
    <div class="adm-card__head">
      <h2 id="featured-home-title" class="adm-card__title">
        {{ t('adminMisc.overview.featured.title') }}
      </h2>
      <RouterLink to="/settings#featured" class="more">
        {{ t('adminMisc.overview.featured.manage') }}
      </RouterLink>
    </div>
    <ErrorState v-if="failed" :error="settings.error.value" @retry="settings.refetch()" />
    <AgSkeleton v-else-if="settings.isPending.value" height="60px" />
    <p v-else-if="rows.length === 0" class="adm-muted">
      {{ t('adminMisc.overview.featured.empty') }}
    </p>
    <ol v-else class="adm-list" data-testid="overview-featured">
      <li v-for="(row, index) in rows" :key="row.id" class="adm-list__item">
        <span class="rank">{{ fmt.number(index + 1) }}</span>
        <span class="title">{{ row.title }}</span>
      </li>
    </ol>
  </section>
</template>

<style scoped>
.more {
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-pri-d);
  text-decoration: none;
}
.rank {
  inline-size: 18px;
  font-size: 13px;
  font-weight: 800;
  color: var(--ag-mut);
}
.title {
  min-inline-size: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 700;
}
ol {
  margin: 0;
  padding: 0;
  list-style: none;
}
</style>
