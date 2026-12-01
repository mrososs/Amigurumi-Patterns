<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { Plus, Tags } from '@lucide/vue';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { ICON_STROKE, iconSizes } from '@amigurumi/design-tokens';
import type { Category } from '@amigurumi/contracts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { useFormat } from '../../../shared/composables/useFormat.ts';
import { useMediaIndex } from '../../../shared/composables/useMediaIndex.ts';
import ConfirmDialog from '../../../shared/ui/ConfirmDialog.vue';
import Drawer from '../../../shared/ui/Drawer.vue';
import ErrorState from '../../../shared/ui/ErrorState.vue';
import PageHeader from '../../../shared/ui/PageHeader.vue';
import { categoryToForm, emptyCategoryForm, type CategoryForm } from '../model.ts';
import { useCategoryAdmin, useTagAdmin } from '../composables/useCategoryAdmin.ts';
import CategoriesTable from '../components/CategoriesTable.vue';
import CategoryFormPanel from '../components/CategoryFormPanel.vue';
import TagsPanel from '../components/TagsPanel.vue';

const { t } = useI18n();
const route = useRoute();
const session = useAdminSessionStore();
const fmt = useFormat();
const categories = useCategoryAdmin();
const tags = useTagAdmin();
const mediaIndex = useMediaIndex();

const editing = ref<{ id: string | null; form: CategoryForm } | null>(null);

const loading = computed(() => categories.query.isPending.value);
const failed = computed(
  () => categories.query.isError.value && categories.items.value.length === 0,
);
const drawerTitle = computed(() =>
  t(
    editing.value?.id
      ? 'adminMisc.categories.form.titleEdit'
      : 'adminMisc.categories.form.titleNew',
  ),
);

function openNew() {
  categories.errors.value = {};
  categories.formError.value = null;
  const next = Math.max(-1, ...categories.items.value.map((c) => c.sortOrder)) + 1;
  editing.value = { id: null, form: emptyCategoryForm(next) };
}
function openEdit(category: Category) {
  categories.errors.value = {};
  categories.formError.value = null;
  editing.value = { id: category.id, form: categoryToForm(category) };
}
function setForm(form: CategoryForm) {
  if (editing.value) editing.value = { id: editing.value.id, form };
}
async function submit() {
  if (!editing.value) return;
  if (await categories.save(editing.value.id, editing.value.form)) editing.value = null;
}
async function confirmDelete() {
  const id = categories.deleteTarget.value?.id;
  if ((await categories.confirmDelete()) && editing.value?.id === id) editing.value = null;
}

onMounted(() => {
  if (route.query.new === '1' && session.canEdit) openNew();
});
</script>

<template>
  <section class="adm-page">
    <PageHeader
      :title="t('adminMisc.categories.title')"
      :subtitle="t('adminMisc.categories.subtitle')"
    >
      <AgButton v-if="session.canEdit" class="adm-btn" @click="openNew">
        <Plus :size="iconSizes.nav" :stroke-width="ICON_STROKE" aria-hidden="true" />
        {{ t('adminMisc.categories.newCategory') }}
      </AgButton>
    </PageHeader>

    <p v-if="!session.canEdit" class="adm-banner adm-banner--info" role="note">
      {{ t('adminMisc.categories.readOnly') }}
    </p>

    <div class="adm-split">
      <div class="adm-split__main adm-stack">
        <ErrorState
          v-if="failed"
          :error="categories.query.error.value"
          @retry="categories.query.refetch()"
        />
        <CategoriesTable
          v-else
          :items="categories.items.value"
          :loading="loading"
          :selected-id="editing?.id ?? null"
          :media="mediaIndex.byId.value"
          :can-edit="session.canEdit"
          @edit="openEdit"
          @delete="categories.requestDelete"
          @move="categories.move"
        >
          <template #empty>
            <StatePanel
              :title="t('adminMisc.categories.empty.title')"
              :body="t('adminMisc.categories.empty.body')"
            >
              <template #icon
                ><Tags :size="iconSizes.large" :stroke-width="ICON_STROKE"
              /></template>
            </StatePanel>
          </template>
        </CategoriesTable>

        <TagsPanel
          :tags="tags.items.value"
          :can-edit="session.canEdit"
          :saving="tags.saving.value"
          :save="tags.save"
          @delete="tags.requestDelete"
        />
      </div>

      <Drawer
        :open="editing !== null"
        :title="drawerTitle"
        :close-label="t('adminMisc.categories.form.close')"
        @close="editing = null"
      >
        <CategoryFormPanel
          v-if="editing"
          :model-value="editing.form"
          :is-new="editing.id === null"
          :errors="categories.errors.value"
          :form-error="categories.formError.value"
          :saving="categories.saving.value"
          :media="mediaIndex.items.value"
          @update:model-value="setForm"
          @submit="submit"
        />
      </Drawer>
    </div>

    <ConfirmDialog
      :open="categories.deleteTarget.value !== null"
      :title="t('adminMisc.categories.remove.title')"
      :confirm-label="t('adminMisc.categories.remove.confirm')"
      tone="danger"
      :busy="categories.deleting.value"
      :error="categories.deleteError.value"
      @confirm="confirmDelete"
      @cancel="categories.cancelDelete"
    >
      <template v-if="categories.deleteTarget.value">
        {{
          t('adminMisc.categories.remove.body', {
            name: categories.deleteTarget.value.name[fmt.locale.value],
          })
        }}
      </template>
    </ConfirmDialog>

    <ConfirmDialog
      :open="tags.deleteTarget.value !== null"
      :title="t('adminMisc.categories.tags.deleteTitle')"
      :confirm-label="t('actions.delete')"
      tone="danger"
      :busy="tags.deleting.value"
      :error="tags.deleteError.value"
      @confirm="tags.confirmDelete"
      @cancel="tags.cancelDelete"
    >
      <template v-if="tags.deleteTarget.value">
        {{
          t('adminMisc.categories.tags.deleteBody', {
            name: tags.deleteTarget.value.name[fmt.locale.value],
          })
        }}
      </template>
    </ConfirmDialog>
  </section>
</template>
