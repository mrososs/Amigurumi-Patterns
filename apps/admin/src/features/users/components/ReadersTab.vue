<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { SearchX, UsersRound } from '@lucide/vue';
import { AgBadge, AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import DataTable from '../../../shared/ui/DataTable.vue';
import Drawer from '../../../shared/ui/Drawer.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import FilterSelect, { type FilterOption } from '../../../shared/ui/FilterSelect.vue';
import Pagination from '../../../shared/ui/Pagination.vue';
import SearchField from '../../../shared/ui/SearchField.vue';
import StatusBadge from '../../../shared/ui/StatusBadge.vue';
import { col } from '../../../shared/ui/table.ts';
import {
  READER_PAGE_SIZE,
  useReaders,
  type Reader,
  type ReaderFilters,
} from '../composables/useReaders.ts';
import ReaderDetail from './ReaderDetail.vue';

const emit = defineEmits<{ total: [count: number] }>();

const { t } = useI18n();
const fmt = useFormat();
const session = useAdminSessionStore();
const readers = useReaders();

const total = computed(() => readers.list.data.value?.total ?? 0);
const loading = computed(() => readers.list.isPending.value);
const failed = computed(() => readers.list.isError.value && !readers.list.data.value);
// The page subtitle shows the reader count.
watch(total, (count) => emit('total', count), { immediate: true });

const columns = computed(() => [
  col<Reader>('name', t('adminMisc.users.columns.name'), { rowHeader: true }),
  col<Reader>('email', t('adminMisc.users.columns.email')),
  col<Reader>('language', t('adminMisc.users.columns.language')),
  col<Reader>('registered', t('adminMisc.users.columns.registered')),
  col<Reader>('status', t('adminMisc.users.columns.status')),
  col<Reader>('lastActive', t('adminMisc.users.columns.lastActive')),
]);

const languageOptions = computed<FilterOption[]>(() => [
  { value: '', label: t('adminShell.filter.all') },
  { value: 'ar', label: t('language.ar') },
  { value: 'en', label: t('language.en') },
]);
const statusOptions = computed<FilterOption[]>(() => [
  { value: '', label: t('adminShell.filter.all') },
  { value: 'active', label: t('adminShell.status.active') },
  { value: 'suspended', label: t('adminShell.status.suspended') },
]);

const pendingTitle = computed(() =>
  readers.pending.value?.next === 'suspended'
    ? t('adminMisc.users.suspend.title')
    : t('adminMisc.users.reactivate.title'),
);
const pendingBody = computed(() => {
  const pending = readers.pending.value;
  if (!pending) return '';
  return t(
    pending.next === 'suspended'
      ? 'adminMisc.users.suspend.body'
      : 'adminMisc.users.reactivate.body',
    { name: pending.reader.displayName },
  );
});
const pendingConfirm = computed(() =>
  readers.pending.value?.next === 'suspended'
    ? t('adminMisc.users.suspend.confirm')
    : t('adminMisc.users.reactivate.confirm'),
);

function setLocale(value: string) {
  readers.filters.locale = value === 'ar' || value === 'en' ? value : '';
}
function setStatus(value: string) {
  const next: ReaderFilters['status'] =
    value === 'active' || value === 'suspended' || value === 'deleted' ? value : '';
  readers.filters.status = next;
}
</script>

<template>
  <div class="adm-stack">
    <p class="adm-banner adm-banner--info" role="note">{{ t('adminMisc.users.privacy.note') }}</p>

    <div class="adm-filters">
      <SearchField
        :model-value="readers.filters.search"
        :placeholder="t('adminMisc.users.search.placeholder')"
        :label="t('adminMisc.users.search.label')"
        @update:model-value="readers.filters.search = $event"
      />
      <FilterSelect
        :label="t('adminMisc.users.filters.language')"
        :options="languageOptions"
        :model-value="readers.filters.locale"
        @update:model-value="setLocale"
      />
      <FilterSelect
        :label="t('adminMisc.users.filters.status')"
        :options="statusOptions"
        :model-value="readers.filters.status"
        @update:model-value="setStatus"
      />
    </div>

    <div class="adm-split">
      <div class="adm-split__main adm-stack">
        <ErrorState
          v-if="failed"
          :error="readers.list.error.value"
          @retry="readers.list.refetch()"
        />
        <template v-else>
          <DataTable
            :columns="columns"
            :data="readers.items.value"
            :loading="loading"
            :selected-id="readers.selectedId.value"
            :caption="t('adminMisc.users.tabs.readers')"
            :get-row-id="(row: Reader) => row.id"
          >
            <template #cell-name="{ row }">
              <button type="button" class="who" @click="readers.select(row.id)">
                <span class="who__avatar" aria-hidden="true">{{
                  [...row.displayName][0]?.toUpperCase()
                }}</span>
                <b>{{ row.displayName }}</b>
              </button>
            </template>
            <template #cell-email="{ row }"
              ><span dir="ltr">{{ row.email }}</span></template
            >
            <template #cell-language="{ row }"
              ><AgBadge>{{ row.locale.toUpperCase() }}</AgBadge></template
            >
            <template #cell-registered="{ row }"
              ><span class="adm-muted">{{ fmt.date(row.createdAt) }}</span></template
            >
            <template #cell-status="{ row }"><StatusBadge :status="row.status" /></template>
            <template #cell-lastActive="{ row }">
              <span class="adm-muted">{{
                row.lastActiveAt ? fmt.relative(row.lastActiveAt) : t('adminMisc.users.never')
              }}</span>
            </template>
            <template #empty>
              <StatePanel
                v-if="readers.hasFilters.value"
                :title="t('adminShell.table.noResults')"
                :body="t('adminShell.table.noResultsBody')"
              >
                <template #icon
                  ><SearchX :size="iconSizes.large" :stroke-width="ICON_STROKE"
                /></template>
                <AgButton variant="secondary" class="adm-btn" @click="readers.clearFilters()">
                  {{ t('adminShell.table.clearFilters') }}
                </AgButton>
              </StatePanel>
              <StatePanel
                v-else
                :title="t('adminMisc.users.empty.title')"
                :body="t('adminMisc.users.empty.body')"
              >
                <template #icon
                  ><UsersRound :size="iconSizes.large" :stroke-width="ICON_STROKE"
                /></template>
              </StatePanel>
            </template>
          </DataTable>
          <Pagination
            v-model:page="readers.filters.page"
            :page-size="READER_PAGE_SIZE"
            :total="total"
          />
        </template>
      </div>

      <Drawer
        :open="readers.selected.value !== null"
        :title="t('adminMisc.users.detail.title')"
        :close-label="t('adminMisc.users.detail.close')"
        @close="readers.select(null)"
      >
        <ReaderDetail
          v-if="readers.selected.value"
          :reader="readers.selected.value"
          :is-owner="session.isOwner"
          @suspend="readers.requestStatusChange(readers.selected.value, 'suspended')"
          @reactivate="readers.requestStatusChange(readers.selected.value, 'active')"
        />
      </Drawer>
    </div>

    <ConfirmDialog
      :open="readers.pending.value !== null"
      :title="pendingTitle"
      :confirm-label="pendingConfirm"
      :tone="readers.pending.value?.next === 'suspended' ? 'danger' : 'primary'"
      :busy="readers.changingStatus.value"
      :error="readers.statusError.value"
      @confirm="readers.confirmStatusChange"
      @cancel="readers.cancelStatusChange"
    >
      {{ pendingBody }}
    </ConfirmDialog>
  </div>
</template>

<style scoped>
.who {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0;
  border: 0;
  background: transparent;
  color: inherit;
  font: inherit;
  cursor: pointer;
  text-align: start;
}
.who__avatar {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: 36px;
  block-size: 36px;
  border-radius: 50%;
  background: var(--ag-apr);
  color: var(--ag-apr-t);
  font-weight: 800;
}
</style>
