import { watch } from 'vue';
import { defineStore } from 'pinia';
import { useQueryClient, type QueryClient } from '@tanstack/vue-query';
import { useApiClient, type ApiClient } from '@amigurumi/api-client';
import { useNative } from '../../../native/index.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { NOTEBOOK_QUERY_KEYS, notebookApiFor } from '../api.ts';
import { createDraftStore } from '../lib/drafts.ts';
import type { NoteFields } from '../lib/model.ts';
import { createNoteSync } from '../lib/noteSync.ts';

/** Answers the app caches that depend on notebook writes (the Library reminders list mirrors note reminders). */
const REFRESH_AFTER_WRITE = ['listNotebookNotes', 'getNotebookSummary', 'listReminders'] as const;

/**
 * The one notebook state of the app: optimistic note sync (with its in-memory retry queue) and unsaved editor drafts.
 *
 * It is scoped to the signed-in reader. Whenever the session user changes (sign-out, session lost, account deletion, or
 * a different account signing in) it forgets every note, queued write and draft, and drops the cached notebook answers,
 * so another account can never see or send what belonged to the previous one. The watch is `sync` so nothing can slip
 * in between the session change and the cleanup.
 */
export const useNotebookStore = defineStore('notebook', () => {
  const session = useSessionStore();
  let client: ApiClient | null = null;
  let queryClient: QueryClient | null = null;
  let wired = false;

  const drafts = createDraftStore(() => session.user?.id ?? null);
  const sync = createNoteSync({
    api: () => {
      if (!client) throw new Error('Notebook used before an API client was bound');
      return notebookApiFor(client);
    },
    onWritten: () => {
      if (!queryClient) return;
      for (const key of REFRESH_AFTER_WRITE) {
        void queryClient.invalidateQueries({ queryKey: [key] });
      }
    },
  });

  function forgetEverything(): void {
    sync.clear();
    drafts.clear();
    queryClient?.removeQueries({
      predicate: (query) => NOTEBOOK_QUERY_KEYS.has(query.queryKey[0]),
    });
  }

  watch(() => session.user?.id ?? null, forgetEverything, { flush: 'sync' });

  /** Called by `useNotebook()`: gives the store its client, and wires retry-on-reconnect once. */
  function bind(nextClient: ApiClient, nextQueryClient: QueryClient): void {
    client = nextClient;
    queryClient = nextQueryClient;
    if (wired) return;
    wired = true;
    sync.queue.attach({
      onOnline(listener) {
        window.addEventListener('online', listener);
        const stopResume = useNative().lifecycle.onResume(listener);
        return () => {
          window.removeEventListener('online', listener);
          stopResume();
        };
      },
    });
  }

  return {
    bind,
    forgetEverything,
    view: sync.view,
    ingest: sync.ingest,
    unconfirmed: sync.unconfirmed,
    unsavedCount: sync.unsavedCount,
    waiting: sync.waiting,
    isDeleted: sync.isDeleted,
    createNote: sync.createNote,
    patchNote: sync.patchNote,
    archive: sync.archive,
    restore: sync.restore,
    remove: sync.remove,
    resolveConflict: sync.resolveConflict,
    retryAll: sync.retryAll,
    saveDraft: (scope: string, fields: NoteFields) => {
      drafts.save(scope, fields);
    },
    loadDraft: (scope: string) => drafts.load(scope),
    discardDraft: (scope: string) => {
      drafts.discard(scope);
    },
    draftCount: () => drafts.size,
    queueSize: () => sync.queue.size,
  };
});

/** `const notebook = useNotebook()`: the store, bound to the app's API client and query cache. */
export function useNotebook() {
  const store = useNotebookStore();
  store.bind(useApiClient(), useQueryClient());
  return store;
}

export type Notebook = ReturnType<typeof useNotebook>;
