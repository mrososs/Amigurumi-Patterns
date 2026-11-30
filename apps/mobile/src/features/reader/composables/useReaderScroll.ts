import { computed, onBeforeUnmount, ref, type Ref } from 'vue';
import {
  applyRestore,
  computeScrollRatio,
  findBlockElement,
  findCurrentHeadingId,
  findTopBlockId,
  scrollToBlock,
  scrollToTop,
  type RestoreTarget,
} from '../lib/position.ts';

/**
 * Scroll state of the reader column: progress ratio, the block at the top of the screen (the reading position),
 * the heading of the current section, and smooth jumps. It works on any scrolling element, so the page gives it
 * the inner scroller of `ion-content`.
 *
 * `scroller` is the element that scrolls; `root` is the element that contains the rendered article.
 */
export function useReaderScroll(scroller: Ref<HTMLElement | null>, root: Ref<HTMLElement | null>) {
  const scrollTop = ref(0);
  const ratio = ref(0);
  const topBlockId = ref<string | null>(null);
  const currentHeadingId = ref<string | null>(null);
  let frame = 0;

  /** True once the user is past the hero, so the top bar can show the pattern title. */
  const pastHero = computed(() => scrollTop.value > 260);

  function measure(): void {
    const el = scroller.value;
    if (!el) return;
    scrollTop.value = el.scrollTop;
    ratio.value = computeScrollRatio(el.scrollTop, el.scrollHeight, el.clientHeight);
    const article = root.value;
    if (article) {
      topBlockId.value = findTopBlockId(article, el);
      currentHeadingId.value = findCurrentHeadingId(article, el);
    }
  }

  /** Call from the scroll event; measurements run at most once per frame. */
  function onScroll(): void {
    if (frame) return;
    const schedule = typeof requestAnimationFrame === 'function' ? requestAnimationFrame : null;
    if (!schedule) {
      measure();
      return;
    }
    frame = schedule(() => {
      frame = 0;
      measure();
    });
  }

  function jumpToBlock(blockId: string, smooth = true): boolean {
    const el = scroller.value;
    const article = root.value;
    if (!el || !article) return false;
    const found = scrollToBlock(article, el, blockId, { smooth });
    if (found) onScroll();
    return found;
  }

  function jumpToTop(smooth = true): void {
    const el = scroller.value;
    if (el) scrollToTop(el, 0, { smooth });
  }

  /** Instantly applies a restore target (no animation) and re-measures. Returns what was done. */
  function restore(target: RestoreTarget): RestoreTarget['kind'] {
    const el = scroller.value;
    const article = root.value;
    if (!el || !article) return 'none';
    const kind = applyRestore(article, el, target);
    measure();
    return kind;
  }

  function hasBlock(blockId: string): boolean {
    return root.value ? findBlockElement(root.value, blockId) !== null : false;
  }

  onBeforeUnmount(() => {
    if (frame && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(frame);
  });

  return {
    scrollTop,
    ratio,
    topBlockId,
    currentHeadingId,
    pastHero,
    measure,
    onScroll,
    jumpToBlock,
    jumpToTop,
    hasBlock,
    restore,
  };
}

export type ReaderScroll = ReturnType<typeof useReaderScroll>;
