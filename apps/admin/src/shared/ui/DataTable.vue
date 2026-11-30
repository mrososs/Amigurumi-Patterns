<script setup lang="ts" generic="T extends object">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  FlexRender,
  getCoreRowModel,
  useVueTable,
  type ColumnDef,
  type Header,
} from '@tanstack/vue-table';
import { ArrowDown, ArrowUp, ChevronsUpDown } from '@lucide/vue';
import { AgSkeleton } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { SortState } from './table.ts';

const props = withDefaults(
  defineProps<{
    columns: ColumnDef<T>[];
    data: readonly T[];
    /** Visually hidden table caption: names the table for assistive technology. */
    caption: string;
    loading?: boolean;
    skeletonRows?: number;
    sort?: SortState | null;
    getRowId?: (row: T) => string;
    selectedId?: string | null;
  }>(),
  {
    loading: false,
    skeletonRows: 6,
    sort: null,
    getRowId: undefined,
    selectedId: null,
  },
);

const emit = defineEmits<{ sort: [columnId: string] }>();
defineSlots<{
  /** One slot per column id: `cell-title`, `cell-status`, ... */
  [cell: `cell-${string}`]: (props: { row: T }) => unknown;
  empty?: () => unknown;
}>();
const { t } = useI18n();

const rows = computed(() => [...props.data]);

const table = useVueTable<T>({
  get data() {
    return rows.value;
  },
  get columns() {
    return props.columns;
  },
  getCoreRowModel: getCoreRowModel(),
  manualSorting: true,
  getRowId: (row, index) => props.getRowId?.(row) ?? String(index),
});

watch(
  () => props.columns,
  (columns) => {
    table.setOptions((previous) => ({ ...previous, columns }));
  },
);

/** Sorting is driven by the server, so a column is sortable when its meta says so. */
function canSort(header: Header<T, unknown>): boolean {
  return header.column.columnDef.meta?.sortable === true;
}

function ariaSort(header: Header<T, unknown>): 'ascending' | 'descending' | 'none' | undefined {
  if (!canSort(header)) return undefined;
  if (props.sort?.id !== header.column.id) return 'none';
  return props.sort.desc ? 'descending' : 'ascending';
}

function headerLabel(header: Header<T, unknown>): string {
  const def = header.column.columnDef.header;
  return typeof def === 'string' ? def : header.column.id;
}

const columnCount = computed(() => props.columns.length);
const skeletons = computed(() => Array.from({ length: props.skeletonRows }, (_, i) => i));
</script>

<template>
  <div class="adm-table-wrap" role="region" :aria-label="caption" tabindex="0">
    <table class="adm-table" :aria-busy="loading || undefined">
      <caption class="sr-only">
        {{
          caption
        }}
      </caption>
      <thead>
        <tr v-for="group in table.getHeaderGroups()" :key="group.id">
          <th
            v-for="header in group.headers"
            :key="header.id"
            scope="col"
            :aria-sort="ariaSort(header)"
            :class="{ 'is-end': header.column.columnDef.meta?.end }"
            :style="{ inlineSize: header.column.columnDef.meta?.width }"
          >
            <button
              v-if="canSort(header)"
              type="button"
              class="adm-th-btn"
              :aria-label="t('adminShell.table.sortBy', { column: headerLabel(header) })"
              @click="emit('sort', header.column.id)"
            >
              <span>{{ headerLabel(header) }}</span>
              <ArrowUp
                v-if="sort?.id === header.column.id && !sort.desc"
                :size="iconSizes.inline"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              <ArrowDown
                v-else-if="sort?.id === header.column.id"
                :size="iconSizes.inline"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
              <ChevronsUpDown
                v-else
                :size="iconSizes.inline"
                :stroke-width="ICON_STROKE"
                aria-hidden="true"
              />
            </button>
            <span v-else-if="header.column.columnDef.meta?.hideHeader" class="sr-only">{{
              headerLabel(header)
            }}</span>
            <FlexRender
              v-else-if="!header.isPlaceholder"
              :render="header.column.columnDef.header"
              :props="header.getContext()"
            />
          </th>
        </tr>
      </thead>
      <tbody>
        <template v-if="loading">
          <tr v-for="n in skeletons" :key="`sk-${n}`" :aria-label="t('adminShell.table.loading')">
            <td v-for="c in columnCount" :key="c"><AgSkeleton height="18px" /></td>
          </tr>
        </template>
        <template v-else>
          <tr
            v-for="row in table.getRowModel().rows"
            :key="row.id"
            :class="{ 'is-selected': selectedId !== null && row.id === selectedId }"
          >
            <component
              :is="cell.column.columnDef.meta?.rowHeader ? 'th' : 'td'"
              v-for="cell in row.getVisibleCells()"
              :key="cell.id"
              :scope="cell.column.columnDef.meta?.rowHeader ? 'row' : undefined"
              :class="{ 'is-end': cell.column.columnDef.meta?.end }"
            >
              <slot :name="`cell-${cell.column.id}`" :row="row.original" />
            </component>
          </tr>
        </template>
      </tbody>
    </table>
    <div v-if="!loading && rows.length === 0" class="adm-table-empty">
      <slot name="empty" />
    </div>
  </div>
</template>
