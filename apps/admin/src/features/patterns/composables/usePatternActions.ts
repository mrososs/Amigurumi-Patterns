import { ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { isApiClientError, useApiMutation, useInvalidate } from '@amigurumi/api-client';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import type { PatternRow } from '../types.ts';

/**
 * Delete and unpublish flows for the patterns table.
 * Delete is owner-only: the UI hides it for other roles and still copes with `403` from the API.
 */
export function usePatternActions() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const target = ref<PatternRow | null>(null);
  const error = ref<string | null>(null);

  const remove = useApiMutation('adminDeletePattern');
  const unpublish = useApiMutation('adminUnpublishPattern');

  function requestDelete(row: PatternRow) {
    if (!session.isOwner) return;
    error.value = null;
    target.value = row;
  }

  function cancelDelete() {
    if (remove.isPending.value) return;
    target.value = null;
    error.value = null;
  }

  function deleteMessage(failure: unknown): string {
    if (isApiClientError(failure)) {
      if (failure.status === 403 || failure.code === 'forbidden')
        return t('adminPatterns.delete.forbidden');
      if (failure.status === 409 || failure.code === 'conflict')
        return t('adminPatterns.delete.conflict');
      if (failure.status === 404 || failure.code === 'not_found')
        return t('adminPatterns.delete.notFound');
    }
    return errorText(failure);
  }

  async function confirmDelete(): Promise<boolean> {
    const row = target.value;
    if (!row) return false;
    error.value = null;
    try {
      await remove.mutateAsync({ params: { id: row.id } });
      target.value = null;
      toast.success(t('adminPatterns.delete.done'));
      await invalidate('adminListPatterns', 'adminAnalyticsOverview');
      return true;
    } catch (failure) {
      error.value = deleteMessage(failure);
      // A pattern that is already gone is not an error worth keeping the dialog open for.
      if (isApiClientError(failure) && failure.code === 'not_found') {
        await invalidate('adminListPatterns');
      }
      return false;
    }
  }

  async function unpublishRow(row: PatternRow): Promise<boolean> {
    try {
      await unpublish.mutateAsync({ params: { id: row.id } });
      toast.success(t('adminPatterns.unpublish.done'));
      await invalidate('adminListPatterns');
      return true;
    } catch (failure) {
      toast.error(errorText(failure));
      return false;
    }
  }

  /** Unpublish from inside the delete dialog ("Unpublish instead"). */
  async function unpublishInstead(): Promise<void> {
    const row = target.value;
    if (!row) return;
    if (await unpublishRow(row)) target.value = null;
  }

  return {
    target,
    error,
    deleting: remove.isPending,
    requestDelete,
    cancelDelete,
    confirmDelete,
    unpublishRow,
    unpublishInstead,
  };
}
