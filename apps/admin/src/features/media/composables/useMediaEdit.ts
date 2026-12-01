import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { isApiClientError, useApiMutation, useInvalidate } from '@amigurumi/api-client';
import type { MediaAsset } from '@amigurumi/contracts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useToast } from '../../../shared/composables/useToast.ts';
import { metaToRequest, validateMeta, type MediaMeta, type MetaErrors } from '../model.ts';

/** Edit alt text and licence, or delete, one photo. Delete in use answers `409`, shown as an explanation. */
export function useMediaEdit() {
  const { t } = useI18n();
  const errorText = useErrorText();
  const toast = useToast();
  const invalidate = useInvalidate();

  const update = useApiMutation('adminUpdateMedia');
  const remove = useApiMutation('adminDeleteMedia');

  const errors = ref<MetaErrors>({});
  const formError = ref<string | null>(null);
  const deleteTarget = ref<MediaAsset | null>(null);
  const deleteError = ref<string | null>(null);

  async function save(id: string, meta: MediaMeta): Promise<boolean> {
    formError.value = null;
    errors.value = validateMeta(meta);
    if (Object.keys(errors.value).length > 0) return false;
    try {
      await update.mutateAsync({ params: { id }, body: metaToRequest(meta) });
      toast.success(t('adminMedia.detail.saved'));
      await invalidate('adminListMedia');
      return true;
    } catch (failure) {
      formError.value = errorText(failure);
      return false;
    }
  }

  function requestDelete(asset: MediaAsset) {
    deleteError.value = null;
    deleteTarget.value = asset;
  }

  function cancelDelete() {
    if (remove.isPending.value) return;
    deleteTarget.value = null;
    deleteError.value = null;
  }

  async function confirmDelete(): Promise<boolean> {
    const asset = deleteTarget.value;
    if (!asset) return false;
    deleteError.value = null;
    try {
      await remove.mutateAsync({ params: { id: asset.id } });
      deleteTarget.value = null;
      toast.success(t('adminMedia.delete.done'));
      await invalidate('adminListMedia');
      return true;
    } catch (failure) {
      deleteError.value =
        isApiClientError(failure) && (failure.code === 'conflict' || failure.status === 409)
          ? t('adminMedia.delete.inUse')
          : errorText(failure);
      return false;
    }
  }

  return {
    errors,
    formError,
    saving: update.isPending,
    save,
    deleteTarget,
    deleteError,
    deleting: remove.isPending,
    requestDelete,
    cancelDelete,
    confirmDelete,
  };
}
