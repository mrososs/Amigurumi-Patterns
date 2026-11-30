import { toValue, type MaybeRefOrGetter } from 'vue';
import { useQueryClient } from '@tanstack/vue-query';
import {
  useApiMutation,
  useApiQuery,
  useInvalidate,
  type ApiClientError,
} from '@amigurumi/api-client';
import type { Highlight, HighlightColor, ReadingProgress, StickyNote } from '@amigurumi/contracts';
import type { Anchor } from '@amigurumi/article-schema';

/**
 * Typed data access for the reader. Everything goes through the shared api-client (`useApiQuery` / `useApiMutation`),
 * so the same code runs against the mock adapter and the real API.
 */

const FAVORITES_PAGE = { page: 1, pageSize: 100 } as const;

export function usePatternQuery(patternId: MaybeRefOrGetter<string>) {
  return useApiQuery('getPattern', () => ({ params: { id: toValue(patternId) } }), {
    retry: false,
  });
}

export function useProgressQuery(
  patternId: MaybeRefOrGetter<string>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  // A reader who never opened the pattern has no progress: the API answers 404, which is not an error for us.
  return useApiQuery('getProgress', () => ({ params: { patternId: toValue(patternId) } }), {
    enabled: () => toValue(enabled),
    retry: false,
    staleTime: 0,
  });
}

export function usePutProgress() {
  return useApiMutation('putProgress');
}

export function useFavoritesQuery(enabled: MaybeRefOrGetter<boolean>) {
  return useApiQuery('listFavorites', () => ({ query: FAVORITES_PAGE }), {
    enabled: () => toValue(enabled),
    retry: false,
  });
}

export function useAnnotationQueries(
  patternId: MaybeRefOrGetter<string | undefined>,
  enabled: MaybeRefOrGetter<boolean>,
) {
  const query = () => ({ query: { patternId: toValue(patternId) } });
  const options = {
    enabled: () => toValue(enabled) && toValue(patternId) !== undefined,
    retry: false,
    // Private lists change from other screens (My notes) and devices: show the cache, then refresh.
    staleTime: 0,
  };
  return {
    highlights: useApiQuery('listHighlights', query, options),
    notes: useApiQuery('listStickyNotes', query, options),
  };
}

/** Query-cache helpers used for optimistic annotation updates. */
export function useAnnotationCache(patternId: MaybeRefOrGetter<string | undefined>) {
  const client = useQueryClient();
  const invalidate = useInvalidate();
  const input = () => ({ query: { patternId: toValue(patternId) } });

  function patchHighlights(update: (items: Highlight[]) => Highlight[]): Highlight[] | undefined {
    const key = ['listHighlights', input()] as const;
    const before = client.getQueryData<{ items: Highlight[] }>(key);
    client.setQueryData<{ items: Highlight[] }>(key, (old) => ({
      items: update(old?.items ?? []),
    }));
    return before?.items;
  }
  function patchNotes(update: (items: StickyNote[]) => StickyNote[]): StickyNote[] | undefined {
    const key = ['listStickyNotes', input()] as const;
    const before = client.getQueryData<{ items: StickyNote[] }>(key);
    client.setQueryData<{ items: StickyNote[] }>(key, (old) => ({
      items: update(old?.items ?? []),
    }));
    return before?.items;
  }
  function restoreHighlights(items: Highlight[] | undefined): void {
    client.setQueryData(['listHighlights', input()], items ? { items } : undefined);
  }
  function restoreNotes(items: StickyNote[] | undefined): void {
    client.setQueryData(['listStickyNotes', input()], items ? { items } : undefined);
  }
  function refresh(): Promise<void> {
    return invalidate('listHighlights', 'listStickyNotes');
  }
  return { patchHighlights, patchNotes, restoreHighlights, restoreNotes, refresh };
}

export interface HighlightDraft {
  id: string;
  patternId: string;
  anchor: Anchor;
  color: HighlightColor;
}

export interface NoteDraft extends HighlightDraft {
  body: string;
}

export function useAnnotationMutations() {
  return {
    putHighlight: useApiMutation('putHighlight'),
    deleteHighlight: useApiMutation('deleteHighlight'),
    putNote: useApiMutation('putStickyNote'),
    deleteNote: useApiMutation('deleteStickyNote'),
  };
}

export function useFavoriteMutations() {
  return {
    add: useApiMutation('addFavorite'),
    remove: useApiMutation('removeFavorite'),
  };
}

export type { ApiClientError, ReadingProgress };
