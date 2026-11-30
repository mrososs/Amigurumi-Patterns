<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { MediaAsset } from '@amigurumi/contracts';
import { PhotoImage } from '@amigurumi/ui';
import DataTable from '../../../shared/ui/DataTable.vue';
import { col } from '../../../shared/ui/table.ts';
import { altFor, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { formatBytes } from '../model.ts';
import LicenceBadge from './LicenceBadge.vue';

defineProps<{ items: readonly MediaAsset[]; loading: boolean; selectedId: string | null }>();
const emit = defineEmits<{ select: [id: string] }>();
const { t } = useI18n();
const fmt = useFormat();

const columns = computed(() => [
  col<MediaAsset>('file', t('adminMedia.columns.file'), { rowHeader: true }),
  col<MediaAsset>('licence', t('adminMedia.columns.licence')),
  col<MediaAsset>('size', t('adminMedia.columns.size')),
  col<MediaAsset>('used', t('adminMedia.columns.used'), { end: true }),
  col<MediaAsset>('uploaded', t('adminMedia.columns.uploaded')),
]);
</script>

<template>
  <DataTable
    :columns="columns"
    :data="items"
    :loading="loading"
    :selected-id="selectedId"
    :caption="t('adminMedia.title')"
    :get-row-id="(row: MediaAsset) => row.id"
  >
    <template #cell-file="{ row }">
      <button type="button" class="file" @click="emit('select', row.id)">
        <span class="file__thumb">
          <PhotoImage
            :src="variantUrl(row.variants, 96)"
            :alt="altFor(row.altText, fmt.locale.value, row.fileName)"
            ratio="1 / 1"
          />
        </span>
        <span class="file__name">{{ row.fileName }}</span>
      </button>
    </template>
    <template #cell-licence="{ row }"><LicenceBadge :status="row.license.status" /></template>
    <template #cell-size="{ row }">
      <span class="adm-muted">{{ formatBytes(row.bytes) }}</span>
    </template>
    <template #cell-used="{ row }">{{ fmt.number(row.usageCount) }}</template>
    <template #cell-uploaded="{ row }">
      <span class="adm-muted">{{ fmt.date(row.createdAt) }}</span>
    </template>
    <template #empty><slot name="empty" /></template>
  </DataTable>
</template>

<style scoped>
.file {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: start;
}
.file__thumb {
  display: block;
  flex: none;
  inline-size: 44px;
  block-size: 44px;
  border-radius: 10px;
  overflow: hidden;
}
.file__name {
  font-weight: 700;
  direction: ltr;
}
</style>
