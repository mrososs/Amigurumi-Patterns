import { computed, nextTick, onBeforeUnmount, ref, watch, type Ref } from 'vue';
import { useQueryClient } from '@tanstack/vue-query';
import { useInvalidate } from '@amigurumi/api-client';
import type { ArticleDocument } from '@amigurumi/article-schema';
import type { ReadingProgress } from '@amigurumi/contracts';
import { useNative } from '../../../native/index.ts';
import { usePutProgress, useProgressQuery } from '../api.ts';
import { chooseRestoreTarget } from '../lib/position.ts';
import { isGone, isRetryableWrite } from '../lib/writeErrors.ts';
import { useWriteQueue } from './useWriteQueue.ts';
import { createProgressSaver } from '../lib/progressSaver.ts';
import type { ReaderScroll } from './useReaderScroll.ts';

export interface ReadingProgressOptions {
  patternId: Ref<string>;
  article: Ref<ArticleDocument | null>;
  signedIn: Ref<boolean>;
  scroll: ReaderScroll;
  /** True when the article is rendered and measurable. */
  ready: Ref<boolean>;
  /** A deep link (notes → reader) decides the position instead of the saved one. */
  deepLinked: Ref<boolean>;
  /** Debounce for saving while scrolling. */
  delayMs?: number;
}

/**
 * Restores the saved reading position (block id first, scroll ratio as a fallback) and saves the position:
 * debounced while scrolling, immediately when the app goes to the background or the reader is left.
 * Nothing is saved before the position was restored, so opening a pattern never overwrites progress with the top.
 */
export function useReadingProgress(options: ReadingProgressOptions) {
  const { patternId, article, signedIn, scroll } = options;
  const native = useNative();
  const queryClient = useQueryClient();
  const invalidate = useInvalidate();
  const { queue } = useWriteQueue();

  const query = useProgressQuery(patternId, () => signedIn.value && article.value !== null);
  const mutation = usePutProgress();
  const restored = ref(false);
  const completedOverride = ref<boolean | null>(null);

  /** 404 only means "never opened before". Any other failure means we do NOT know the saved place. */
  const hasNoProgress = computed(() => isGone(query.error.value));
  const progressLoadFailed = computed(
    () => signedIn.value && query.isError.value && !hasNoProgress.value,
  );
  // While the saved place cannot be read nothing is restored AND nothing is saved: a fresh position (the top of the
  // article) must never overwrite the real one on the server.
  const settled = computed(
    () => !signedIn.value || query.isSuccess.value || (query.isError.value && hasNoProgress.value),
  );
  const completedAt = computed(() => query.data.value?.completedAt ?? null);
  const isCompleted = computed(() => completedOverride.value ?? completedAt.value !== null);

  function snapshot() {
    if (!restored.value || !signedIn.value) return null;
    return { scrollRatio: scroll.ratio.value, blockId: scroll.topBlockId.value };
  }

  function writeProgress(
    scrollRatio: number,
    blockId: string | null,
    completed?: boolean,
  ): Promise<ReadingProgress> | null {
    const revision = article.value?.revision;
    if (revision === undefined) return null;
    return mutation.mutateAsync({
      params: { patternId: patternId.value },
      body: {
        scrollRatio,
        blockId,
        articleRevision: revision,
        ...(completed === undefined ? {} : { completed }),
      },
    });
  }

  const saver = createProgressSaver({
    delayMs: options.delayMs ?? 1500,
    snapshot,
    save: ({ scrollRatio, blockId }) => {
      const run = async (): Promise<void> => {
        const saved = await writeProgress(scrollRatio, blockId);
        if (saved) {
          queryClient.setQueryData(
            ['getProgress', { params: { patternId: patternId.value } }],
            saved,
          );
        }
      };
      // A failed save is kept in memory and retried (back online, back in the foreground, back-off). The latest position wins.
      void run().catch((error: unknown) => {
        if (isRetryableWrite(error)) queue.enqueue('progress:' + patternId.value, run);
      });
    },
  });

  watch([scroll.ratio, scroll.topBlockId], () => {
    if (restored.value && signedIn.value) saver.schedule();
  });

  /** Sends the position now when it changed, and refreshes the library lists that show progress. */
  function flush(): void {
    const hadPending = saver.pending;
    saver.flush();
    if (hadPending) void invalidate('listProgress');
  }

  // Restore once the article is on screen and the saved position (if any) has been answered.
  watch(
    [options.ready, settled],
    async ([ready, isSettled]) => {
      if (!ready || !isSettled || restored.value) return;
      await nextTick();
      if (!options.deepLinked.value) {
        const target = chooseRestoreTarget(query.data.value ?? null, scroll.hasBlock);
        if (target.kind !== 'none' && scroll.scrollTop.value < 80) {
          scroll.restore(target);
          // Fonts and images can still shift the layout; apply once more if the reader has not touched the page.
          const placed = scroll.scrollTop.value;
          setTimeout(() => {
            if (Math.abs(scroll.scrollTop.value - placed) < 4) scroll.restore(target);
          }, 400);
        }
      }
      scroll.measure();
      saver.seed({ scrollRatio: scroll.ratio.value, blockId: scroll.topBlockId.value });
      restored.value = true;
    },
    { immediate: true },
  );

  async function setCompleted(
    completed: boolean,
  ): Promise<{ ok: true } | { ok: false; error: unknown }> {
    if (!signedIn.value) return { ok: false, error: new Error('not signed in') };
    completedOverride.value = completed;
    try {
      const saved = await writeProgress(scroll.ratio.value, scroll.topBlockId.value, completed);
      if (saved) {
        queryClient.setQueryData(
          ['getProgress', { params: { patternId: patternId.value } }],
          saved,
        );
      }
      completedOverride.value = null;
      void invalidate('listProgress');
      return { ok: true };
    } catch (error) {
      completedOverride.value = null;
      return { ok: false, error };
    }
  }

  const stopPause = native.lifecycle.onPause(flush);
  onBeforeUnmount(() => {
    stopPause();
    flush();
  });

  return {
    restored,
    isCompleted,
    completedAt,
    setCompleted,
    flush,
    saver,
    /** The saved place could not be read (not a 404): reading continues, saving is paused until a retry works. */
    progressLoadFailed,
    retryProgress: () => query.refetch(),
  };
}
