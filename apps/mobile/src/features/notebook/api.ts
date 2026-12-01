import { computed, toValue, type MaybeRefOrGetter } from 'vue';
import { useInfiniteQuery } from '@tanstack/vue-query';
import {
  useApiClient,
  useApiQuery,
  type ApiClient,
  type ApiClientError,
  type CallOutput,
} from '@amigurumi/api-client';
import { listQuery, type ListParams } from './lib/model.ts';
import type { NotebookWriteApi } from './lib/noteSync.ts';

type NotebookPage = CallOutput<'listNotebookNotes'>;

/** Operation ids whose cached answers hold notebook content. They are all dropped when the account changes. */
export const NOTEBOOK_QUERY_KEYS: ReadonlySet<unknown> = new Set([
  'listNotebookNotes',
  'getNotebookSummary',
  'getNotebookNote',
]);

/** Adapts the typed API client to what the notebook sync needs. */
export function notebookApiFor(client: ApiClient): NotebookWriteApi {
  return {
    create: (input) => client.call('createNotebookNote', { body: input }),
    update: (id, changes, expectedUpdatedAt) =>
      client.call('updateNotebookNote', {
        params: { id },
        body: { ...changes, expectedUpdatedAt },
      }),
    get: (id) => client.call('getNotebookNote', { params: { id } }),
    archive: (id) => client.call('archiveNotebookNote', { params: { id } }),
    restore: (id) => client.call('restoreNotebookNote', { params: { id } }),
    remove: async (id) => {
      await client.call('deleteNotebookNote', { params: { id } });
    },
  };
}

/** The notebook list, one page at a time (`pageSize` 50) with "show more". Re-read whenever the screen opens. */
export function useNotebookList(
  params: MaybeRefOrGetter<ListParams>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  const client = useApiClient();
  return useInfiniteQuery<NotebookPage, ApiClientError>({
    queryKey: computed(() => ['listNotebookNotes', { ...toValue(params) }]),
    queryFn: ({ pageParam }) =>
      client.call('listNotebookNotes', {
        query: listQuery(toValue(params), typeof pageParam === 'number' ? pageParam : 1),
      }),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function useNotebookSummary(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('getNotebookSummary', undefined, {
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}

export function useNotebookNoteQuery(
  id: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  return useApiQuery('getNotebookNote', () => ({ params: { id: toValue(id) } }), {
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
    refetchOnMount: 'always',
  });
}
