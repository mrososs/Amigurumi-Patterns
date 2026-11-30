import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
  isApiClientError,
  useApiMutation,
  useApiQuery,
  useInvalidate,
} from '@amigurumi/api-client';
import type { Category, Tag } from '@amigurumi/contracts';
import { fieldIssue, useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import {
  categoryInput,
  moveCategory,
  sortCategories,
  validateCategory,
  type CategoryField,
  type CategoryForm,
  type FieldErrors,
} from '../model.ts';

/** Categories: list, create, replace, reorder and delete. Tags live in `useTagAdmin`. */
export function useCategoryAdmin() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();

  const query = useApiQuery('listCategories');
  // The contract types list items as unknown (generic list helper); the client validates them in development.
  const items = computed(() => sortCategories((query.data.value?.items ?? []) as Category[]));

  const create = useApiMutation('adminCreateCategory');
  const replace = useApiMutation('adminUpdateCategory');
  const remove = useApiMutation('adminDeleteCategory');

  const errors = ref<FieldErrors<CategoryField>>({});
  const formError = ref<string | null>(null);
  const deleteTarget = ref<Category | null>(null);
  const deleteError = ref<string | null>(null);

  async function refresh() {
    await invalidate('listCategories', 'listTags');
  }

  /** Create when `id` is null, otherwise replace. */
  async function save(id: string | null, form: CategoryForm): Promise<boolean> {
    formError.value = null;
    errors.value = validateCategory(form);
    if (Object.keys(errors.value).length > 0) return false;
    try {
      const body = categoryInput(form);
      if (id) await replace.mutateAsync({ params: { id }, body });
      else await create.mutateAsync({ body });
      toast.success(
        t(id ? 'adminMisc.categories.form.saved' : 'adminMisc.categories.form.created'),
      );
      await refresh();
      return true;
    } catch (failure) {
      if (isApiClientError(failure) && failure.code === 'conflict') {
        errors.value = { ...errors.value, slug: true };
        formError.value = t('adminMisc.categories.form.slugTaken');
      } else {
        if (fieldIssue(failure, 'slug')) errors.value = { ...errors.value, slug: true };
        formError.value = errorText(failure);
      }
      return false;
    }
  }

  async function move(index: number, direction: -1 | 1): Promise<void> {
    const changes = moveCategory(items.value, index, direction);
    try {
      for (const change of changes) {
        const category = items.value.find((c) => c.id === change.id);
        if (!category) continue;
        await replace.mutateAsync({
          params: { id: category.id },
          body: {
            slug: category.slug,
            name: category.name,
            description: category.description,
            coverMediaId: category.coverMediaId,
            sortOrder: change.sortOrder,
          },
        });
      }
      if (changes.length > 0) toast.success(t('adminMisc.categories.reordered'));
    } catch (failure) {
      toast.error(errorText(failure));
    } finally {
      await refresh();
    }
  }

  function requestDelete(category: Category) {
    deleteError.value = null;
    deleteTarget.value = category;
  }

  function cancelDelete() {
    if (remove.isPending.value) return;
    deleteTarget.value = null;
    deleteError.value = null;
  }

  async function confirmDelete(): Promise<boolean> {
    const category = deleteTarget.value;
    if (!category) return false;
    deleteError.value = null;
    try {
      await remove.mutateAsync({ params: { id: category.id } });
      deleteTarget.value = null;
      toast.success(t('adminMisc.categories.remove.done'));
      await refresh();
      return true;
    } catch (failure) {
      deleteError.value =
        isApiClientError(failure) && (failure.code === 'conflict' || failure.status === 409)
          ? t('adminMisc.categories.remove.inUse')
          : errorText(failure);
      return false;
    }
  }

  return {
    query,
    items,
    errors,
    formError,
    saving: computed(() => create.isPending.value || replace.isPending.value),
    save,
    move,
    deleteTarget,
    deleteError,
    deleting: remove.isPending,
    requestDelete,
    cancelDelete,
    confirmDelete,
  };
}

/** Tags: list, create, replace, delete. */
export function useTagAdmin() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();

  const query = useApiQuery('listTags');
  const items = computed(() => (query.data.value?.items ?? []) as Tag[]);

  const create = useApiMutation('adminCreateTag');
  const replace = useApiMutation('adminUpdateTag');
  const remove = useApiMutation('adminDeleteTag');

  const deleteTarget = ref<Tag | null>(null);
  const deleteError = ref<string | null>(null);

  async function refresh() {
    await invalidate('listTags', 'listCategories');
  }

  async function save(id: string | null, body: { slug: string; name: { ar: string; en: string } }) {
    try {
      if (id) await replace.mutateAsync({ params: { id }, body });
      else await create.mutateAsync({ body });
      toast.success(t('adminMisc.categories.tags.saved'));
      await refresh();
      return null;
    } catch (failure) {
      return isApiClientError(failure) && failure.code === 'conflict'
        ? t('adminMisc.categories.form.slugTaken')
        : errorText(failure);
    }
  }

  async function confirmDelete(): Promise<boolean> {
    const tag = deleteTarget.value;
    if (!tag) return false;
    deleteError.value = null;
    try {
      await remove.mutateAsync({ params: { id: tag.id } });
      deleteTarget.value = null;
      toast.success(t('adminMisc.categories.tags.deleted'));
      await refresh();
      return true;
    } catch (failure) {
      deleteError.value = errorText(failure);
      return false;
    }
  }

  return {
    query,
    items,
    save,
    saving: computed(() => create.isPending.value || replace.isPending.value),
    deleteTarget,
    deleteError,
    deleting: remove.isPending,
    requestDelete: (tag: Tag) => {
      deleteError.value = null;
      deleteTarget.value = tag;
    },
    cancelDelete: () => {
      deleteTarget.value = null;
      deleteError.value = null;
    },
    confirmDelete,
  };
}
