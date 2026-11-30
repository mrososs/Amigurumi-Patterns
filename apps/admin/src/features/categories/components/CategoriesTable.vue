<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { ArrowDown, ArrowUp, Pencil, Trash2 } from '@lucide/vue';
import type { Category, MediaAsset } from '@amigurumi/contracts';
import { PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import DataTable from '../../../shared/ui/DataTable.vue';
import { col } from '../../../shared/ui/table.ts';
import { altFor, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';

const props = defineProps<{
  items: readonly Category[];
  loading: boolean;
  selectedId: string | null;
  media: ReadonlyMap<string, MediaAsset>;
  canEdit: boolean;
}>();
const emit = defineEmits<{
  edit: [category: Category];
  delete: [category: Category];
  move: [index: number, direction: -1 | 1];
}>();

const { t } = useI18n();
const fmt = useFormat();

const columns = computed(() => [
  col<Category>('category', t('adminMisc.categories.columns.category'), { rowHeader: true }),
  col<Category>('patterns', t('adminMisc.categories.columns.patterns'), { end: true }),
  col<Category>('order', t('adminMisc.categories.columns.order')),
  col<Category>('actions', t('adminMisc.categories.columns.actions'), {
    end: true,
    hideHeader: true,
  }),
]);

function index(row: Category): number {
  return props.items.findIndex((c) => c.id === row.id);
}
function cover(row: Category): MediaAsset | null {
  return row.coverMediaId ? (props.media.get(row.coverMediaId) ?? null) : null;
}
function coverSrc(row: Category): string | null {
  const asset = cover(row);
  return asset ? variantUrl(asset.variants, 96) : null;
}
function coverAlt(row: Category): string {
  const name = row.name[fmt.locale.value];
  const asset = cover(row);
  return asset ? altFor(asset.altText, fmt.locale.value, name) : name;
}
</script>

<template>
  <DataTable
    :columns="columns"
    :data="items"
    :loading="loading"
    :selected-id="selectedId"
    :caption="t('adminMisc.categories.title')"
    :get-row-id="(row: Category) => row.id"
  >
    <template #cell-category="{ row }">
      <div class="cat">
        <span class="cat__thumb">
          <PhotoImage :src="coverSrc(row)" :alt="coverAlt(row)" ratio="1 / 1" />
        </span>
        <div class="adm-cell-title">
          <div class="adm-cell-title__name">{{ row.name[fmt.locale.value] }}</div>
          <div class="adm-cell-title__meta">/{{ row.slug }}</div>
        </div>
      </div>
    </template>
    <template #cell-patterns="{ row }"
      ><b>{{ fmt.number(row.patternCount) }}</b></template
    >
    <template #cell-order="{ row }">
      <span class="order">
        <span class="order__n">{{ fmt.number(row.sortOrder) }}</span>
        <template v-if="canEdit">
          <button
            type="button"
            class="adm-icon-btn"
            :disabled="index(row) === 0"
            :aria-label="t('adminMisc.categories.moveUp', { name: row.name[fmt.locale.value] })"
            @click="emit('move', index(row), -1)"
          >
            <ArrowUp :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
          </button>
          <button
            type="button"
            class="adm-icon-btn"
            :disabled="index(row) === items.length - 1"
            :aria-label="t('adminMisc.categories.moveDown', { name: row.name[fmt.locale.value] })"
            @click="emit('move', index(row), 1)"
          >
            <ArrowDown :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
          </button>
        </template>
      </span>
    </template>
    <template #cell-actions="{ row }">
      <span v-if="canEdit" class="acts">
        <button
          type="button"
          class="adm-icon-btn"
          :aria-label="t('adminMisc.categories.edit', { name: row.name[fmt.locale.value] })"
          @click="emit('edit', row)"
        >
          <Pencil :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
        </button>
        <button
          type="button"
          class="adm-icon-btn adm-icon-btn--danger"
          :aria-label="t('adminMisc.categories.delete', { name: row.name[fmt.locale.value] })"
          @click="emit('delete', row)"
        >
          <Trash2 :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
        </button>
      </span>
    </template>
    <template #empty><slot name="empty" /></template>
  </DataTable>
</template>

<style scoped>
.cat {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  min-inline-size: 200px;
}
.cat__thumb {
  display: block;
  flex: none;
  inline-size: 56px;
  block-size: 56px;
  border-radius: 12px;
  overflow: hidden;
}
.order {
  display: inline-flex;
  align-items: center;
  gap: 2px;
}
.order__n {
  min-inline-size: 24px;
  margin-inline-end: 4px;
}
.acts {
  display: inline-flex;
  gap: 2px;
}
</style>
