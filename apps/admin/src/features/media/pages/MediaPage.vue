<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Image, ImagePlus, LayoutGrid, List, SearchX, Upload } from '@lucide/vue';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import Drawer from '../../../shared/ui/Drawer.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import FilterSelect, { type FilterOption } from '../../../shared/ui/FilterSelect.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import Pagination from '../../../shared/ui/Pagination.vue';
import SearchField from '../../../shared/ui/SearchField.vue';
import { LICENSE_STATUSES, licenceKey } from '../model.ts';
import { MEDIA_PAGE_SIZE, useMediaList } from '../composables/useMediaList.ts';
import { useMediaEdit } from '../composables/useMediaEdit.ts';
import { useMediaUpload } from '../composables/useMediaUpload.ts';
import LicenceLegend from '../components/LicenceLegend.vue';
import MediaDetailPanel from '../components/MediaDetailPanel.vue';
import MediaGrid from '../components/MediaGrid.vue';
import MediaListTable from '../components/MediaListTable.vue';
import UploadDialog from '../components/UploadDialog.vue';

const { t } = useI18n();
const fmt = useFormat();
const route = useRoute();
const session = useAdminSessionStore();

const library = useMediaList();
const edit = useMediaEdit();
const flow = useMediaUpload();
const uploadOpen = ref(false);
const dragging = ref(false);

const total = computed(() => library.list.data.value?.total ?? 0);
const loading = computed(() => library.list.isPending.value);
const failed = computed(() => library.list.isError.value && !library.list.data.value);

const licenceOptions = computed<FilterOption[]>(() => [
  { value: '', label: t('adminShell.filter.all') },
  ...LICENSE_STATUSES.map((s) => ({ value: s, label: t(`adminMedia.licence.${licenceKey(s)}`) })),
]);

const usageOptions = computed<FilterOption[]>(() => [
  { value: 'all', label: t('adminMedia.filters.all') },
  { value: 'unused', label: t('adminMedia.filters.unused') },
]);

function openUpload(file: File | null = null) {
  if (!session.canEdit) return;
  flow.reset();
  if (file) flow.choose(file);
  uploadOpen.value = true;
}

function onDrop(event: DragEvent) {
  dragging.value = false;
  openUpload(event.dataTransfer?.files[0] ?? null);
}

onMounted(() => {
  if (route.query.upload === '1') openUpload();
});
watch(
  () => route.query.upload,
  (value) => {
    if (value === '1') openUpload();
  },
);

async function onSave(meta: Parameters<typeof edit.save>[1]) {
  if (library.selected.value) await edit.save(library.selected.value.id, meta);
}

async function onConfirmDelete() {
  const id = edit.deleteTarget.value?.id;
  if (await edit.confirmDelete()) {
    if (id && library.selectedId.value === id) library.select(null);
  }
}
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMedia.title')"
      :subtitle="t('adminMedia.subtitle', { count: fmt.number(total) })"
    >
      <AgButton v-if="session.canEdit" class="adm-btn" @click="openUpload()">
        <Upload :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMedia.upload') }}
      </AgButton>
    </PageHeader>

    <div
      v-if="session.canEdit"
      class="drop"
      :class="{ 'is-over': dragging }"
      @dragover.prevent="dragging = true"
      @dragleave="dragging = false"
      @drop.prevent="onDrop"
    >
      <span class="drop__icon"
        ><ImagePlus :size="24" :stroke-width="ICON_STROKE" aria-hidden="true"
      /></span>
      <div class="drop__text">
        <div class="drop__title">{{ t('adminMedia.dropzone.title') }}</div>
        <div class="adm-muted">{{ t('adminMedia.dropzone.body') }}</div>
      </div>
      <AgButton variant="secondary" class="adm-btn" @click="openUpload()">
        {{ t('adminMedia.dropzone.choose') }}
      </AgButton>
    </div>

    <div class="adm-filters">
      <SearchField
        :model-value="library.filters.search"
        :placeholder="t('adminMedia.search.placeholder')"
        :label="t('adminMedia.search.label')"
        @update:model-value="library.filters.search = $event"
      />
      <FilterSelect
        :label="t('adminMedia.filters.licence')"
        :options="licenceOptions"
        :model-value="library.filters.license"
        @update:model-value="
          library.filters.license = LICENSE_STATUSES.find((s) => s === $event) ?? ''
        "
      />
      <FilterSelect
        :label="t('adminMedia.filters.usage')"
        :options="usageOptions"
        :model-value="library.filters.unused ? 'unused' : 'all'"
        @update:model-value="library.filters.unused = $event === 'unused'"
      />
      <span class="adm-filters__spacer" />
      <div class="views" role="group" :aria-label="t('adminMedia.view.label')">
        <button
          type="button"
          class="adm-icon-btn"
          :aria-pressed="library.filters.view === 'grid'"
          :aria-label="t('adminMedia.view.grid')"
          @click="library.filters.view = 'grid'"
        >
          <LayoutGrid :size="iconSizes.nav" :stroke-width="ICON_STROKE" />
        </button>
        <button
          type="button"
          class="adm-icon-btn"
          :aria-pressed="library.filters.view === 'list'"
          :aria-label="t('adminMedia.view.list')"
          @click="library.filters.view = 'list'"
        >
          <List :size="iconSizes.nav" :stroke-width="ICON_STROKE" />
        </button>
      </div>
    </div>

    <LicenceLegend />

    <div class="adm-split">
      <div class="adm-split__main">
        <ErrorState
          v-if="failed"
          :error="library.list.error.value"
          :title="t('adminMedia.error.title')"
          @retry="library.list.refetch()"
        />
        <template v-else>
          <MediaGrid
            v-if="library.filters.view === 'grid' && (loading || library.items.value.length > 0)"
            :items="library.items.value"
            :loading="loading"
            :selected-id="library.selectedId.value"
            @select="library.select"
          />
          <MediaListTable
            v-else-if="library.filters.view === 'list'"
            :items="library.items.value"
            :loading="loading"
            :selected-id="library.selectedId.value"
            @select="library.select"
          >
            <template #empty><span /></template>
          </MediaListTable>
          <StatePanel
            v-if="!loading && library.items.value.length === 0"
            :title="
              library.hasFilters.value
                ? t('adminShell.table.noResults')
                : t('adminMedia.empty.title')
            "
            :body="
              library.hasFilters.value
                ? t('adminShell.table.noResultsBody')
                : t('adminMedia.empty.body')
            "
          >
            <template #icon>
              <SearchX
                v-if="library.hasFilters.value"
                :size="iconSizes.large"
                :stroke-width="ICON_STROKE"
              />
              <Image v-else :size="iconSizes.large" :stroke-width="ICON_STROKE" />
            </template>
            <AgButton
              v-if="library.hasFilters.value"
              variant="secondary"
              class="adm-btn"
              @click="library.clearFilters()"
            >
              {{ t('adminShell.table.clearFilters') }}
            </AgButton>
          </StatePanel>
          <Pagination
            v-model:page="library.filters.page"
            :page-size="MEDIA_PAGE_SIZE"
            :total="total"
          />
        </template>
      </div>

      <Drawer
        :open="library.selected.value !== null"
        :title="t('adminMedia.detail.title')"
        :close-label="t('adminMedia.detail.close')"
        @close="library.select(null)"
      >
        <MediaDetailPanel
          v-if="library.selected.value"
          :key="library.selected.value.id"
          :asset="library.selected.value"
          :can-edit="session.canEdit"
          :saving="edit.saving.value"
          :errors="edit.errors.value"
          :form-error="edit.formError.value"
          @save="onSave"
          @delete="edit.requestDelete(library.selected.value)"
        />
      </Drawer>
    </div>

    <UploadDialog :open="uploadOpen" :flow="flow" @close="uploadOpen = false" />

    <ConfirmDialog
      :open="edit.deleteTarget.value !== null"
      :title="t('adminMedia.delete.title')"
      :confirm-label="t('adminMedia.delete.confirm')"
      tone="danger"
      :busy="edit.deleting.value"
      :error="edit.deleteError.value"
      @confirm="onConfirmDelete"
      @cancel="edit.cancelDelete"
    >
      <template v-if="edit.deleteTarget.value">
        {{ t('adminMedia.delete.body', { name: edit.deleteTarget.value.fileName }) }}
      </template>
    </ConfirmDialog>
  </section>
</template>

<style scoped>
.drop {
  display: flex;
  align-items: center;
  gap: var(--ag-space-4);
  padding: 18px 22px;
  border: 2px dashed var(--ag-line2);
  border-radius: var(--ag-radius-lg);
  background: var(--ag-surf);
}
.drop.is-over {
  border-color: var(--ag-pri);
  background: var(--ag-soft);
}
.drop__icon {
  display: grid;
  place-items: center;
  flex: none;
  inline-size: 48px;
  block-size: 48px;
  border-radius: 14px;
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
.drop__text {
  flex: 1;
  min-inline-size: 0;
  font-size: 13px;
}
.drop__title {
  font-size: 15px;
  font-weight: 800;
}
.views {
  display: flex;
  gap: 4px;
}
.views .adm-icon-btn[aria-pressed='true'] {
  background: var(--ag-soft);
  color: var(--ag-pri-d);
}
@media (max-width: 599px) {
  .drop {
    flex-wrap: wrap;
  }
}
</style>
