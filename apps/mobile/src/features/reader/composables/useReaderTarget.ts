import { computed, nextTick, ref, watch, type Ref } from 'vue';
import type { LocationQuery } from 'vue-router';
import { parseReaderTarget, type ReaderTarget } from '../lib/deepLink.ts';
import { findBlockElement } from '../lib/position.ts';
import type { ReaderScroll } from './useReaderScroll.ts';

/** Briefly pulse an element (CSS `ag-pulse`; a static outline when the system asks for reduced motion). */
export function pulseElement(el: HTMLElement, durationMs = 1800): void {
  el.classList.remove('ag-pulse');
  // restart the animation when pulsed twice in a row
  el.getBoundingClientRect();
  el.classList.add('ag-pulse');
  setTimeout(() => {
    el.classList.remove('ag-pulse');
  }, durationMs);
}

/**
 * Opens the reader at a note or highlight: `?block=<id>&start=..&end=..&annotation=<id>`.
 * Scrolls instantly to the passage (the reader came from another screen, there is nothing to animate from), then pulses
 * the highlighted text, or the paragraph when the annotation is not drawn (yet).
 *
 * When the annotation is known and its text moved after an edit (`relocated`), `locate` returns its CURRENT block, which
 * wins over the stored block id of the link.
 */
export function useReaderTarget(
  query: Ref<LocationQuery>,
  ready: Ref<boolean>,
  scroll: ReaderScroll,
  root: Ref<HTMLElement | null>,
  locate: (annotationId: string) => { blockId: string } | null = () => null,
) {
  const target = computed<ReaderTarget | null>(() => parseReaderTarget(query.value));
  const applied = ref<string | null>(null);
  const corrected = ref<string | null>(null);

  async function go(blockId: string, annotationId: string | null): Promise<void> {
    await nextTick();
    if (!scroll.jumpToBlock(blockId, false)) return;
    const article = root.value;
    if (!article) return;
    setTimeout(() => {
      const mark = annotationId
        ? article.querySelector<HTMLElement>(`mark[data-annotation-id="${annotationId}"]`)
        : null;
      const el = mark ?? findBlockElement(article, blockId);
      if (el) pulseElement(el);
    }, 150);
  }

  watch(
    [target, ready],
    ([next, isReady]) => {
      if (!next || !isReady) return;
      const key = `${next.blockId}:${next.start ?? ''}:${next.end ?? ''}:${next.annotationId ?? ''}`;
      if (applied.value === key) return;
      applied.value = key;
      corrected.value = null;
      void go(locate(next.annotationId ?? '')?.blockId ?? next.blockId, next.annotationId);
    },
    { immediate: true },
  );

  // The saved annotations arrive after the article: if the passage moved, follow it.
  watch(
    () => (target.value?.annotationId ? locate(target.value.annotationId) : null),
    (location) => {
      const next = target.value;
      if (!location || !next || !ready.value || location.blockId === next.blockId) return;
      const key = `${next.annotationId ?? ''}:${location.blockId}`;
      if (corrected.value === key) return;
      corrected.value = key;
      void go(location.blockId, next.annotationId);
    },
  );

  return { target, hasTarget: computed(() => target.value !== null) };
}
