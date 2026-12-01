import { onBeforeUnmount, watch, type Ref } from 'vue';

/**
 * Pattern text can be read, selected, highlighted and noted, but it cannot be copied, cut, dragged out or shared through
 * the page's own menus. This is a DETERRENT for article text only; it does not and cannot stop a screenshot (that is the
 * native `FLAG_SECURE` scope) or Android's own selection toolbar entries ("Share", "Web search"), which the page cannot
 * intercept. Text selection stays enabled on purpose: highlights and sticky notes are created from a selection, so never
 * use `user-select: none` here.
 *
 * Copying inside a text field (the reader's own notes, the notebook) is never blocked.
 */
const EDITABLE =
  'textarea, input, select, [contenteditable=""], [contenteditable="true"], [data-ag-allow-clipboard]';

export function isEditableTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(EDITABLE) !== null;
}

/** Events handled: `copy`, `cut`, `dragstart` and the context menu (long press on Android). */
export const GUARDED_EVENTS = ['copy', 'cut', 'dragstart', 'contextmenu'] as const;

export function blockArticleClipboard(event: Event): void {
  if (isEditableTarget(event.target)) return;
  event.preventDefault();
}

/** Attach the guard to the element that contains ONLY the rendered article (never the notes UI). */
export function useArticleClipboardGuard(root: Ref<HTMLElement | null>): void {
  let attached: HTMLElement | null = null;

  function detach(): void {
    if (!attached) return;
    for (const name of GUARDED_EVENTS) attached.removeEventListener(name, blockArticleClipboard);
    attached = null;
  }

  watch(
    root,
    (el) => {
      detach();
      if (!el) return;
      for (const name of GUARDED_EVENTS) el.addEventListener(name, blockArticleClipboard);
      attached = el;
    },
    { immediate: true, flush: 'post' },
  );
  onBeforeUnmount(detach);
}
