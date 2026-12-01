<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { BookOpen, Plus, SearchX } from '@lucide/vue';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useCategories } from '../../../shared/composables/useCategories.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { useUnconfirmedMedia } from '../../../shared/composables/useUnconfirmedMedia.ts';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import Pagination from '../../../shared/ui/Pagination.vue';
import { usePatternActions } from '../composables/usePatternActions.ts';
import { PATTERN_PAGE_SIZE, usePatternList } from '../composables/usePatternList.ts';
import { usePatternCounts } from '../../../shared/composables/usePatternCounts.ts';
import { sortDirection } from '../types.ts';
import ArchiveRestoreDialogs from '../components/ArchiveRestoreDialogs.vue';
import DeletePatternDialog from '../components/DeletePatternDialog.vue';
import LicenceBanner from '../components/LicenceBanner.vue';
import PatternFilters from '../components/PatternFilters.vue';
import PatternsTable from '../components/PatternsTable.vue';

const { t } = useI18n();
const fmt = useFormat();
const session = useAdminSessionStore();

const { filters, list, hasFilters, clearFilters, setSort, setStatus } = usePatternList();
const counts = usePatternCounts();
const categories = useCategories();
const unconfirmed = useUnconfirmedMedia();
const actions = usePatternActions();

const rows = computed(() => list.data.value?.items ?? []);
const total = computed(() => list.data.value?.total ?? 0);
const loading = computed(() => list.isPending.value);
const failed = computed(() => list.isError.value && !list.data.value);

const subtitle = computed(() => {
  const all = counts.value.all;
  return all === null
    ? t('adminPatterns.subtitleEmpty')
    : t('adminPatterns.subtitle', { count: fmt.number(all) });
});
</script>

<template>
  <section class="adm-page">
    <PageHeader :title="t('adminPatterns.title')" :subtitle="subtitle">
      <RouterLink v-if="session.canEdit" to="/patterns/new" class="ag-btn ag-btn--primary adm-btn">
        <Plus :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminPatterns.newPattern') }}
      </RouterLink>
    </PageHeader>

    <LicenceBanner v-if="unconfirmed.total.value > 0" :count="unconfirmed.total.value" />

    <PatternFilters
      :filters="filters"
      :counts="counts"
      :categories="categories.options.value"
      @update:search="filters.search = $event"
      @update:status="setStatus"
      @update:locale="filters.locale = $event === 'ar' || $event === 'en' ? $event : ''"
      @update:category="filters.categoryId = $event"
      @update:sort="setSort"
    />

    <ErrorState
      v-if="failed"
      :error="list.error.value"
      :title="t('adminPatterns.error.title')"
      @retry="list.refetch()"
    />
    <template v-else>
      <PatternsTable
        :rows="rows"
        :loading="loading"
        :sort="sortDirection(filters.sort)"
        :category-names="categories.names.value"
        :can-edit="session.canEdit"
        :can-delete="session.isOwner"
        @sort="setSort"
        @delete="actions.requestDelete"
        @unpublish="actions.unpublishRow"
        @archive="actions.requestArchive"
        @restore="actions.requestRestore"
      >
        <template #empty>
          <StatePanel
            v-if="hasFilters"
            :title="t('adminShell.table.noResults')"
            :body="t('adminShell.table.noResultsBody')"
          >
            <template #icon
              ><SearchX :size="iconSizes.large" :stroke-width="ICON_STROKE"
            /></template>
            <AgButton variant="secondary" class="adm-btn" @click="clearFilters">
              {{ t('adminShell.table.clearFilters') }}
            </AgButton>
          </StatePanel>
          <StatePanel
            v-else
            :title="t('adminPatterns.empty.title')"
            :body="t('adminPatterns.empty.body')"
          >
            <template #icon
              ><BookOpen :size="iconSizes.large" :stroke-width="ICON_STROKE"
            /></template>
            <RouterLink v-if="session.canEdit" to="/patterns/new">{{
              t('adminPatterns.newPattern')
            }}</RouterLink>
          </StatePanel>
        </template>
      </PatternsTable>
      <Pagination v-model:page="filters.page" :page-size="PATTERN_PAGE_SIZE" :total="total" />
    </template>

    <DeletePatternDialog
      :target="actions.target.value"
      :busy="actions.busy.value"
      :error="actions.error.value"
      @confirm="actions.confirm"
      @cancel="actions.cancel"
      @archive="actions.archiveInstead"
    />
    <ArchiveRestoreDialogs
      :archive-target="actions.archiveTarget.value"
      :restore-target="actions.restoreTarget.value"
      :busy="actions.busy.value"
      :error="actions.error.value"
      @confirm="actions.confirm"
      @cancel="actions.cancel"
    />
  </section>
</template>
