import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { NotebookNote } from '@amigurumi/contracts';
import { useLocale } from '../../../shared/components/useLocale.ts';
import { useToast } from '../../../shared/components/useToast.ts';
import type { WriteResult } from '../lib/noteSync.ts';
import { useNotebook } from './useNotebook.ts';

/** Where the notebook list lives (the Notes tab). */
export const NOTEBOOK_HOME = '/tabs/notes';

/**
 * What a reader can do with one note besides editing its text: pin, complete, archive, restore, delete (after a
 * confirmation), and answer a "changed elsewhere" conflict. Shared by the details screen and the editor so both
 * behave the same. Every outcome is told to the reader (toast), nothing fails silently.
 */
export function useNoteActions(
  id: () => string,
  options: { onTheirs?: (note: NotebookNote) => void } = {},
) {
  const notebook = useNotebook();
  const router = useRouter();
  const toast = useToast();
  const { t } = useLocale();

  const deleteOpen = ref(false);
  const busy = ref(false);
  const view = computed(() => notebook.view(id()));
  /** True while the note has changes the server refused because it changed elsewhere. */
  const conflictOpen = computed(() => view.value?.status === 'conflict');

  /** Says what happened for a result that is not a plain success. Returns true when the action worked. */
  function report(result: WriteResult): boolean {
    if (result.ok) return true;
    if (result.kind === 'queued') toast(t('notebook.sync.willRetry'), 'error');
    else if (result.kind === 'conflict') return false;
    else if (result.kind === 'gone') {
      toast(t('notebook.errors.notFound'), 'error');
      void router.replace(NOTEBOOK_HOME);
    } else toast(t('notebook.errors.actionFailed'), 'error');
    return false;
  }

  async function guarded(step: () => Promise<WriteResult>, done?: string): Promise<boolean> {
    if (busy.value) return false;
    busy.value = true;
    try {
      const ok = report(await step());
      if (ok && done) toast(t(done));
      return ok;
    } finally {
      busy.value = false;
    }
  }

  const archive = async (): Promise<void> => {
    if (await guarded(() => notebook.archive(id()), 'notebook.detail.archivedToast')) {
      await router.replace(NOTEBOOK_HOME);
    }
  };
  const restore = async (): Promise<void> => {
    await guarded(() => notebook.restore(id()), 'notebook.detail.restoredToast');
  };
  const confirmDelete = async (): Promise<void> => {
    deleteOpen.value = false;
    if (await guarded(() => notebook.remove(id()), 'notebook.detail.deletedToast')) {
      await router.replace(NOTEBOOK_HOME);
    }
  };
  /** Optimistic edit (tick an item, pin, complete). Not blocked by other writes: taps can follow each other quickly. */
  const patch = async (changes: Parameters<typeof notebook.patchNote>[1]): Promise<boolean> =>
    report(await notebook.patchNote(id(), changes));

  async function resolveConflict(keep: 'mine' | 'theirs'): Promise<void> {
    busy.value = true;
    try {
      const result = await notebook.resolveConflict(id(), keep);
      if (result.ok && keep === 'theirs') options.onTheirs?.(result.note);
      else if (!result.ok) report(result);
    } finally {
      busy.value = false;
    }
  }

  return {
    view,
    busy,
    deleteOpen,
    conflictOpen,
    archive,
    restore,
    askDelete: () => {
      deleteOpen.value = true;
    },
    cancelDelete: () => {
      deleteOpen.value = false;
    },
    confirmDelete,
    patch,
    resolveConflict,
    report,
  };
}
