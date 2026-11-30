import { computed, ref } from 'vue';
import { useI18n } from 'vue-i18n';
import { isApiClientError, useApiMutation, useInvalidate } from '@amigurumi/api-client';
import { useToast } from '../../../shared/composables/useToast.ts';
import { useErrorText } from '../../../shared/composables/useErrorText.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import type { PatternRow } from '../types.ts';

export type RowAction = 'delete' | 'archive' | 'restore';

/**
 * Row actions of the patterns table: unpublish, archive, restore (archived back to draft) and delete.
 * Delete is owner-only; archive and restore are for owners and editors. The UI hides what a role cannot do and still
 * copes with `403` from the API. A failed request never closes a dialog as if it had worked.
 */
export function usePatternActions() {
  const { t } = useI18n();
  const toast = useToast();
  const errorText = useErrorText();
  const invalidate = useInvalidate();
  const session = useAdminSessionStore();

  const remove = useApiMutation('adminDeletePattern');
  const unpublish = useApiMutation('adminUnpublishPattern');
  const archive = useApiMutation('adminArchivePattern');

  /** The pattern a confirmation dialog is about, and which dialog it is. */
  const pending = ref<{ action: RowAction; row: PatternRow } | null>(null);
  const error = ref<string | null>(null);

  const target = computed(() => (pending.value?.action === 'delete' ? pending.value.row : null));
  const archiveTarget = computed(() =>
    pending.value?.action === 'archive' ? pending.value.row : null,
  );
  const restoreTarget = computed(() =>
    pending.value?.action === 'restore' ? pending.value.row : null,
  );
  const busy = computed(
    () => remove.isPending.value || archive.isPending.value || unpublish.isPending.value,
  );

  function request(action: RowAction, row: PatternRow) {
    if (action === 'delete' && !session.isOwner) return;
    if (action !== 'delete' && !session.canEdit) return;
    error.value = null;
    pending.value = { action, row };
  }

  function cancel() {
    if (busy.value) return;
    pending.value = null;
    error.value = null;
  }

  function messageFor(action: RowAction, failure: unknown): string {
    if (isApiClientError(failure)) {
      if (failure.status === 403 || failure.code === 'forbidden')
        return action === 'delete'
          ? t('adminPatterns.delete.forbidden')
          : t('adminPatterns.archive.notAllowed');
      if (action === 'delete' && (failure.status === 409 || failure.code === 'conflict'))
        return t('adminPatterns.delete.conflict');
      if (failure.status === 404 || failure.code === 'not_found')
        return t('adminPatterns.delete.notFound');
    }
    return errorText(failure);
  }

  async function confirm(): Promise<boolean> {
    const current = pending.value;
    if (!current) return false;
    error.value = null;
    const params = { id: current.row.id };
    try {
      if (current.action === 'delete') await remove.mutateAsync({ params });
      else if (current.action === 'archive') await archive.mutateAsync({ params });
      else await unpublish.mutateAsync({ params });
      pending.value = null;
      toast.success(
        t(`adminPatterns.${current.action === 'delete' ? 'delete' : current.action}.done`),
      );
      await invalidate('adminListPatterns', 'adminAnalyticsOverview');
      return true;
    } catch (failure) {
      error.value = messageFor(current.action, failure);
      // A pattern that is already gone is not worth keeping a stale row for.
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

  /** "Archive instead" from inside the delete dialog: swaps to the archive confirmation. */
  function archiveInstead() {
    const current = pending.value;
    if (!current || busy.value) return;
    error.value = null;
    pending.value = { action: 'archive', row: current.row };
  }

  return {
    target,
    archiveTarget,
    restoreTarget,
    error,
    busy,
    deleting: remove.isPending,
    requestDelete: (row: PatternRow) => {
      request('delete', row);
    },
    requestArchive: (row: PatternRow) => {
      request('archive', row);
    },
    requestRestore: (row: PatternRow) => {
      request('restore', row);
    },
    cancel,
    confirm,
    unpublishRow,
    archiveInstead,
  };
}
