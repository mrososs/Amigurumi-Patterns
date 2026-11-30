import { onBeforeUnmount, onMounted, shallowRef, type Ref } from 'vue';
import { selectionToAnchor } from '@amigurumi/article-renderer';
import type { Anchor, ArticleDocument } from '@amigurumi/article-schema';

export interface ToolbarRect {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

export interface ActiveSelection {
  anchor: Anchor;
  text: string;
  rect: ToolbarRect;
}

/**
 * Watches the document selection and, when it is a valid single-block selection inside the article, exposes it as an
 * anchor plus the on-screen rectangle where the floating toolbar should appear. Multi-block selections, selections
 * outside the article and empty selections yield `null` (the toolbar stays hidden).
 */
export function useSelectionToolbar(
  root: Ref<HTMLElement | null>,
  article: Ref<ArticleDocument | null>,
  options: { delayMs?: number } = {},
) {
  const active = shallowRef<ActiveSelection | null>(null);
  let timer: ReturnType<typeof setTimeout> | null = null;
  const delay = options.delayMs ?? 150;

  function read(): ActiveSelection | null {
    const el = root.value;
    const doc = article.value;
    if (!el || !doc) return null;
    const selection = el.ownerDocument.getSelection();
    const anchor = selectionToAnchor(doc, selection, el);
    if (!anchor || !selection || selection.rangeCount === 0) return null;
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    return {
      anchor,
      text: anchor.quote,
      rect: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right },
    };
  }

  function update(): void {
    active.value = read();
  }

  function onSelectionChange(): void {
    if (timer !== null) clearTimeout(timer);
    // Selection handles fire many events while dragging: wait until the selection settles.
    timer = setTimeout(update, delay);
  }

  /** Re-measure after the page scrolled so the toolbar follows the selected text. */
  function refreshRect(): void {
    if (active.value) update();
  }

  function clear(): void {
    if (timer !== null) clearTimeout(timer);
    root.value?.ownerDocument.getSelection()?.removeAllRanges();
    active.value = null;
  }

  onMounted(() => {
    document.addEventListener('selectionchange', onSelectionChange);
  });
  onBeforeUnmount(() => {
    document.removeEventListener('selectionchange', onSelectionChange);
    if (timer !== null) clearTimeout(timer);
  });

  return { active, clear, refreshRect, update };
}
