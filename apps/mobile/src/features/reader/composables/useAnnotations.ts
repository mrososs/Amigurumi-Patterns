import { computed, watch, type Ref } from 'vue';
import type { Anchor, ArticleDocument } from '@amigurumi/article-schema';
import type { HighlightColor } from '@amigurumi/contracts';
import { useAnnotationCache, useAnnotationMutations, useAnnotationQueries } from '../api.ts';
import { resolveAnnotations, type AnnotationEntry } from '../lib/annotations.ts';
import { uuidv7 } from '../lib/uuid.ts';
import { isGone, isRetryableWrite } from '../lib/writeErrors.ts';
import { useWriteQueue } from './useWriteQueue.ts';

/**
 * - `ok`: the server has it.
 * - `queued`: the network failed; the change is shown, kept in memory and retried (not saved yet).
 * - otherwise the server refused it for good (403, 404, 409, validation); the change was rolled back.
 */
export type ActionResult =
  { ok: true; id: string } | { ok: false; id: string; queued: boolean; error: unknown };

export interface NoteInput {
  /** Existing note id when editing; omitted for a new note (a UUIDv7 is generated here). */
  id?: string;
  anchor: Anchor;
  body: string;
  color: HighlightColor;
}

/**
 * Highlights and notes of one pattern, resolved against the CURRENT article revision on every load, plus the writes.
 *
 * Writes are optimistic and idempotent (client-made UUIDv7 ids sent with `PUT`, so a retry never duplicates).
 * When the network fails the change stays on screen and waits in the in-memory write queue; when the server refuses it
 * the change is rolled back. Deleting works for every entry, including orphaned ones, and a 404 on delete counts as done.
 */
export function useAnnotations(
  patternId: Ref<string>,
  article: Ref<ArticleDocument | null>,
  enabled: Ref<boolean>,
) {
  const queries = useAnnotationQueries(patternId, enabled);
  const cache = useAnnotationCache(patternId);
  const mutations = useAnnotationMutations();
  const { queue, pending } = useWriteQueue();

  const resolved = computed(() =>
    resolveAnnotations(
      article.value,
      queries.highlights.data.value?.items ?? [],
      queries.notes.data.value?.items ?? [],
    ),
  );

  const isLoading = computed(
    () => queries.highlights.isPending.value || queries.notes.isPending.value,
  );
  const isError = computed(() => queries.highlights.isError.value || queries.notes.isError.value);

  /** Annotations the article was edited under (made against an older revision). */
  const outdatedCount = computed(() => resolved.value.entries.filter((e) => e.outdated).length);

  // Once the queue drains, take the server's word for everything (until then the optimistic copy must stay).
  watch(pending, (now, before) => {
    if (now === 0 && before > 0) void cache.refresh();
  });

  function find(id: string): AnnotationEntry | undefined {
    return resolved.value.entries.find((e) => e.id === id);
  }

  async function commit(
    key: string,
    id: string,
    run: () => Promise<unknown>,
    rollback: () => void,
    toleratesGone = false,
  ): Promise<ActionResult> {
    const attempt = async (): Promise<void> => {
      try {
        await run();
      } catch (error) {
        if (!(toleratesGone && isGone(error))) throw error;
      }
    };
    try {
      await attempt();
      if (pending.value === 0) await cache.refresh();
      return { ok: true, id };
    } catch (error) {
      if (isRetryableWrite(error)) {
        queue.enqueue(key, attempt);
        return { ok: false, id, queued: true, error };
      }
      rollback();
      return { ok: false, id, queued: false, error };
    }
  }

  async function saveHighlight(
    anchor: Anchor,
    color: HighlightColor,
    id: string = uuidv7(),
  ): Promise<ActionResult> {
    const createdAt =
      queries.highlights.data.value?.items.find((h) => h.id === id)?.createdAt ??
      new Date().toISOString();
    const pattern = patternId.value;
    const before = await cache.patchHighlights((items) => [
      ...items.filter((h) => h.id !== id),
      { id, patternId: pattern, anchor, color, createdAt },
    ]);
    return commit(
      `highlight:${id}`,
      id,
      () =>
        mutations.putHighlight.mutateAsync({
          params: { id },
          body: { patternId: pattern, anchor, color },
        }),
      () => {
        cache.restoreHighlights(before);
      },
    );
  }

  async function removeHighlight(id: string): Promise<ActionResult> {
    const before = await cache.patchHighlights((items) => items.filter((h) => h.id !== id));
    return commit(
      `highlight:${id}`,
      id,
      () => mutations.deleteHighlight.mutateAsync({ params: { id } }),
      () => {
        cache.restoreHighlights(before);
      },
      true,
    );
  }

  async function saveNote(input: NoteInput): Promise<ActionResult> {
    const id = input.id ?? uuidv7();
    const existing = queries.notes.data.value?.items.find((n) => n.id === id);
    const now = new Date().toISOString();
    const pattern = patternId.value;
    const before = await cache.patchNotes((items) => [
      ...items.filter((n) => n.id !== id),
      {
        id,
        patternId: pattern,
        anchor: input.anchor,
        body: input.body,
        color: input.color,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      },
    ]);
    return commit(
      `note:${id}`,
      id,
      () =>
        mutations.putNote.mutateAsync({
          params: { id },
          body: { patternId: pattern, anchor: input.anchor, body: input.body, color: input.color },
        }),
      () => {
        cache.restoreNotes(before);
      },
    );
  }

  async function removeNote(id: string): Promise<ActionResult> {
    const before = await cache.patchNotes((items) => items.filter((n) => n.id !== id));
    return commit(
      `note:${id}`,
      id,
      () => mutations.deleteNote.mutateAsync({ params: { id } }),
      () => {
        cache.restoreNotes(before);
      },
      true,
    );
  }

  /**
   * Manual re-attach of an orphaned note or highlight: the reader selected new text, so the same id is written again
   * with the NEW anchor (made against the current article revision). Body and colour are kept.
   */
  function reattach(id: string, anchor: Anchor): Promise<ActionResult> {
    const entry = find(id);
    if (!entry) {
      return Promise.resolve({
        ok: false,
        id,
        queued: false,
        error: new Error('annotation not found'),
      });
    }
    return entry.kind === 'note'
      ? saveNote({ id, anchor, body: entry.body ?? '', color: entry.color })
      : saveHighlight(anchor, entry.color, id);
  }

  return {
    resolved,
    isLoading,
    isError,
    outdatedCount,
    find,
    saveHighlight,
    removeHighlight,
    saveNote,
    removeNote,
    reattach,
  };
}
