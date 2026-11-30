<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { AgSkeleton, PhotoImage } from '@amigurumi/ui';
import type { CallOutput } from '@amigurumi/api-client';
import { altFor, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import LicenceBadge from '../../media/components/LicenceBadge.vue';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';

type Row = CallOutput<'adminListPatterns'>['items'][number];

defineProps<{ rows: readonly Row[]; loading: boolean }>();
const { t } = useI18n();
const fmt = useFormat();

function whenText(row: Row): string {
  if (row.status === 'published' && row.publishedAt)
    return t('adminMisc.overview.recent.publishedAt', { when: fmt.relative(row.publishedAt) });
  if (row.status === 'scheduled' && row.scheduledFor)
    return t('adminMisc.overview.recent.scheduledAt', { when: fmt.dateTime(row.scheduledFor) });
  return t('adminMisc.overview.recent.updated', { when: fmt.relative(row.updatedAt) });
}
</script>

<template>
  <section class="adm-card" aria-labelledby="recent-title">
    <div class="adm-card__head">
      <h2 id="recent-title" class="adm-card__title">{{ t('adminMisc.overview.recent.title') }}</h2>
      <RouterLink to="/patterns" class="more">{{
        t('adminMisc.overview.recent.viewAll')
      }}</RouterLink>
    </div>
    <ul v-if="loading" class="adm-list" aria-hidden="true">
      <li v-for="n in 4" :key="n" class="adm-list__item"><AgSkeleton height="40px" /></li>
    </ul>
    <p v-else-if="rows.length === 0" class="adm-muted">
      {{ t('adminMisc.overview.recent.empty') }}
    </p>
    <ul v-else class="adm-list">
      <li v-for="row in rows" :key="row.id" class="adm-list__item">
        <span class="adm-thumb">
          <PhotoImage
            :src="row.cover ? variantUrl(row.cover.variants, 96) : null"
            :alt="row.cover ? altFor(row.cover.altText, fmt.locale.value, row.title) : row.title"
            ratio="1 / 1"
          />
        </span>
        <div class="item__text">
          <div class="item__title">{{ row.title }}</div>
          <div class="adm-muted item__when">{{ whenText(row) }}</div>
        </div>
        <LicenceBadge
          v-if="row.cover && row.cover.licenseStatus !== 'confirmed'"
          :status="row.cover.licenseStatus"
        />
        <StatusBadge :status="row.status" />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.more {
  font-size: 13px;
  font-weight: 700;
  color: var(--ag-pri-d);
  text-decoration: none;
}
.item__text {
  flex: 1;
  min-inline-size: 0;
}
.item__title {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 700;
}
.item__when {
  font-size: 12px;
}
</style>
