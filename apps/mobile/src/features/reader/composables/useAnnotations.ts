import { computed, type Ref } from 'vue';
import type { Anchor, ArticleDocument } from '@amigurumi/article-schema';
import type { HighlightColor } from '@amigurumi/contracts';
import { useAnnotationCache, useAnnotationMutations, useAnnotationQueries } from '../api.ts';
import { resolveAnnotations, type AnnotationEntry } from '../lib/annotations.ts';
import { uuidv7 } from '../lib/uuid.ts';

export type ActionResult = { ok: true; id: string } | { ok: false };

export interface NoteInput {
  /** Existing note id when editing; omitted for a new note (a UUIDv7 is generated here). */
  id?: string;
  anchor: Anchor;
  body: string;
  color: HighlightColor;
}

/**
 * Highlights and notes of one pattern, resolved against the current article, plus the write actions.
 * Writes are optimistic (the cache is patched first, rolled back on failure) and idempotent: ids are client-made UUIDv7s
 * sent with `PUT`, so a retry never creates a duplicate.
 */
export function useAnnotations(
  patternId: Ref<string>,
  article: Ref<ArticleDocument | null>,
  enabled: Ref<boolean>,
) {
  const queries = useAnnotationQueries(patternId, enabled);
  const cache = useAnnotationCache(patternId);
  const mutations = useAnnotationMutations();

  const resolved = computed(() =>
    article.value
      ? resolveAnnotations(
          article.value,
          queries.highlights.data.value?.items ?? [],
          queries.notes.data.value?.items ?? [],
        )
      : { entries: [] as AnnotationEntry[], rendered: [] },
  );

  const isLoading = computed(
    () => queries.highlights.isPending.value || queries.notes.isPending.value,
  );
  const isError = computed(() => queries.highlights.isError.value || queries.notes.isError.value);

  function find(id: string): AnnotationEntry | undefined {
    return resolved.value.entries.find((e) => e.id === id);
  }

  async function saveHighlight(
    anchor: Anchor,
    color: HighlightColor,
    id: string = uuidv7(),
  ): Promise<ActionResult> {
    const createdAt =
      queries.highlights.data.value?.items.find((h) => h.id === id)?.createdAt ??
      new Date().toISOString();
    const before = cache.patchHighlights((items) => [
      ...items.filter((h) => h.id !== id),
      { id, patternId: patternId.value, anchor, color, createdAt },
    ]);
    try {
      await mutations.putHighlight.mutateAsync({
        params: { id },
        body: { patternId: patternId.value, anchor, color },
      });
      await cache.refresh();
      return { ok: true, id };
    } catch {
      cache.restoreHighlights(before);
      return { ok: false };
    }
  }

  async function removeHighlight(id: string): Promise<ActionResult> {
    const before = cache.patchHighlights((items) => items.filter((h) => h.id !== id));
    try {
      await mutations.deleteHighlight.mutateAsync({ params: { id } });
      await cache.refresh();
      return { ok: true, id };
    } catch {
      cache.restoreHighlights(before);
      return { ok: false };
    }
  }

  async function saveNote(input: NoteInput): Promise<ActionResult> {
    const id = input.id ?? uuidv7();
    const existing = queries.notes.data.value?.items.find((n) => n.id === id);
    const now = new Date().toISOString();
    const before = cache.patchNotes((items) => [
      ...items.filter((n) => n.id !== id),
      {
        id,
        patternId: patternId.value,
        anchor: input.anchor,
        body: input.body,
        color: input.color,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
    ]);
    try {
      await mutations.putNote.mutateAsync({
        params: { id },
        body: {
          patternId: patternId.value,
          anchor: input.anchor,
          body: input.body,
          color: input.color,
        },
      });
      await cache.refresh();
      return { ok: true, id };
    } catch {
      cache.restoreNotes(before);
      return { ok: false };
    }
  }

  async function removeNote(id: string): Promise<ActionResult> {
    const before = cache.patchNotes((items) => items.filter((n) => n.id !== id));
    try {
      await mutations.deleteNote.mutateAsync({ params: { id } });
      await cache.refresh();
      return { ok: true, id };
    } catch {
      cache.restoreNotes(before);
      return { ok: false };
    }
  }

  return {
    resolved,
    isLoading,
    isError,
    find,
    saveHighlight,
    removeHighlight,
    saveNote,
    removeNote,
  };
}
