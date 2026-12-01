<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Archive, ArchiveRestore, Eye, EyeOff, Pencil, Trash2, TriangleAlert } from '@lucide/vue';
import { AgBadge, PhotoImage } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import DataTable from '../../../shared/ui/DataTable.vue';
import RowMenu from '../../../shared/ui/RowMenu.vue';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';
import { col, type SortState } from '../../../shared/ui/table.ts';
import { altFor, variantUrl } from '../../../shared/media.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import type { PatternRow, PatternSortKey } from '../types.ts';

const props = defineProps<{
  rows: readonly PatternRow[];
  loading: boolean;
  sort: SortState;
  /** category id -> display name in the interface language */
  categoryNames: ReadonlyMap<string, string>;
  canEdit: boolean;
  canDelete: boolean;
}>();

const emit = defineEmits<{
  sort: [key: PatternSortKey];
  delete: [row: PatternRow];
  unpublish: [row: PatternRow];
  archive: [row: PatternRow];
  restore: [row: PatternRow];
}>();

const { t } = useI18n();
const fmt = useFormat();

const columns = computed(() => [
  col<PatternRow>('title', t('adminPatterns.columns.pattern'), { sortable: true, rowHeader: true }),
  col<PatternRow>('language', t('adminPatterns.columns.language')),
  col<PatternRow>('category', t('adminPatterns.columns.category')),
  col<PatternRow>('designer', t('adminPatterns.columns.designer')),
  col<PatternRow>('status', t('adminPatterns.columns.status'), { width: '130px' }),
  col<PatternRow>('views', t('adminPatterns.columns.views'), { sortable: true, end: true }),
  col<PatternRow>('updated', t('adminPatterns.columns.updated'), { sortable: true }),
  col<PatternRow>('actions', t('adminShell.table.actions'), { end: true, hideHeader: true }),
]);

function onSort(id: string) {
  if (id === 'title' || id === 'views' || id === 'updated') emit('sort', id);
}

function coverUrl(row: PatternRow): string | null {
  return row.cover ? variantUrl(row.cover.variants, 96) : null;
}

function views(row: PatternRow): string {
  return row.status === 'published' || row.views > 0
    ? fmt.number(row.views)
    : t('adminPatterns.noViews');
}

/**
 * Licence of the cover photo, from `MediaRef.licenseStatus`. An absent status means UNKNOWN (older servers),
 * and unknown is never treated as confirmed.
 */
function licenceWarning(row: PatternRow): 'unconfirmed' | 'unknown' | null {
  if (!row.cover) return null;
  const status = row.cover.licenseStatus;
  if (status === undefined) return 'unknown';
  return status === 'confirmed' ? null : 'unconfirmed';
}

function licenceText(row: PatternRow): string {
  return licenceWarning(row) === 'unknown'
    ? t('adminPatterns.licence.rowUnknown')
    : t('adminPatterns.licence.rowWarning');
}

function canArchive(row: PatternRow): boolean {
  return props.canEdit && row.status !== 'archived';
}

function canRestore(row: PatternRow): boolean {
  return props.canEdit && row.status === 'archived';
}

function canUnpublish(row: PatternRow): boolean {
  return props.canEdit && (row.status === 'published' || row.status === 'scheduled');
}
</script>

<template>
  <DataTable
    :columns="columns"
    :data="rows"
    :loading="loading"
    :sort="sort"
    :caption="t('adminPatterns.title')"
    :get-row-id="(row: PatternRow) => row.id"
    @sort="onSort"
  >
    <template #cell-title="{ row }">
      <div class="pcell">
        <span class="pcell__thumb">
          <PhotoImage
            :src="coverUrl(row)"
            :alt="row.cover ? altFor(row.cover.altText, fmt.locale.value, row.title) : row.title"
            ratio="1 / 1"
          />
        </span>
        <div class="adm-cell-title">
          <div class="adm-cell-title__name" :title="row.title">
            {{ row.title }}
          </div>
          <div class="adm-cell-title__meta">/{{ row.slug }}</div>
        </div>
        <span
          v-if="licenceWarning(row)"
          class="pcell__warn"
          :title="licenceText(row)"
          role="img"
          :aria-label="licenceText(row)"
        >
          <TriangleAlert :size="iconSizes.inline" :stroke-width="ICON_STROKE" />
        </span>
      </div>
    </template>
    <template #cell-language="{ row }">
      <AgBadge>{{ row.locale.toUpperCase() }}</AgBadge>
    </template>
    <template #cell-category="{ row }">{{ categoryNames.get(row.categoryId) ?? '' }}</template>
    <template #cell-designer="{ row }">{{ row.designer.name }}</template>
    <template #cell-status="{ row }">
      <StatusBadge :status="row.status" />
      <div v-if="row.status === 'scheduled' && row.scheduledFor" class="adm-hint">
        {{ t('adminPatterns.scheduledFor', { date: fmt.dateTime(row.scheduledFor) }) }}
      </div>
    </template>
    <template #cell-views="{ row }"
      ><span class="adm-cell-strong">{{ views(row) }}</span></template
    >
    <template #cell-updated="{ row }">
      <span class="adm-muted">{{ fmt.shortDate(row.updatedAt) }}</span>
    </template>
    <template #cell-actions="{ row }">
      <span class="pactions">
        <RouterLink
          :to="`/patterns/${row.id}/preview`"
          class="adm-icon-btn"
          :aria-label="`${t('adminPatterns.actions.preview')}: ${row.title}`"
        >
          <Eye :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
        </RouterLink>
        <RouterLink
          v-if="canEdit"
          :to="`/patterns/${row.id}/edit`"
          class="adm-icon-btn"
          :aria-label="`${t('adminPatterns.actions.edit')}: ${row.title}`"
        >
          <Pencil :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" />
        </RouterLink>
        <RowMenu
          v-if="canUnpublish(row) || canArchive(row) || canRestore(row) || canDelete"
          :label="t('adminPatterns.actions.more', { title: row.title })"
        >
          <button
            v-if="canUnpublish(row)"
            type="button"
            role="menuitem"
            class="adm-menu-item"
            @click="emit('unpublish', row)"
          >
            <EyeOff :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" aria-hidden="true" />
            {{ t('adminPatterns.actions.unpublish') }}
          </button>
          <button
            v-if="canArchive(row)"
            type="button"
            role="menuitem"
            class="adm-menu-item"
            @click="emit('archive', row)"
          >
            <Archive :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" aria-hidden="true" />
            {{ t('adminPatterns.actions.archive') }}
          </button>
          <button
            v-if="canRestore(row)"
            type="button"
            role="menuitem"
            class="adm-menu-item"
            @click="emit('restore', row)"
          >
            <ArchiveRestore
              :size="iconSizes.inline + 1"
              :stroke-width="ICON_STROKE"
              aria-hidden="true"
            />
            {{ t('adminPatterns.actions.restore') }}
          </button>
          <button
            v-if="canDelete"
            type="button"
            role="menuitem"
            class="adm-menu-item adm-menu-item--danger"
            @click="emit('delete', row)"
          >
            <Trash2 :size="iconSizes.inline + 1" :stroke-width="ICON_STROKE" aria-hidden="true" />
            {{ t('adminPatterns.actions.delete') }}
          </button>
        </RowMenu>
      </span>
    </template>
    <template #empty><slot name="empty" /></template>
  </DataTable>
</template>

<style scoped>
.pcell {
  display: flex;
  align-items: center;
  gap: var(--ag-space-3);
  min-inline-size: 220px;
}
.pcell__thumb {
  display: block;
  flex: none;
  inline-size: 52px;
  block-size: 52px;
  border-radius: 10px;
  overflow: hidden;
}
.pcell__warn {
  display: inline-grid;
  place-items: center;
  flex: none;
  color: var(--ag-warning);
}
.pactions {
  display: inline-flex;
  justify-content: flex-end;
  gap: 2px;
}
</style>
