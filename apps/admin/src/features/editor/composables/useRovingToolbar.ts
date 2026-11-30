import { nextTick, onBeforeUnmount, onMounted, type Ref } from 'vue';

const ITEM = '[data-toolbar-item]:not([disabled])';

/**
 * Roving tabindex for a `role="toolbar"`: one tab stop for the whole bar, arrow keys move between controls,
 * Home / End jump to the ends. Arrow direction follows the document direction.
 * Controls opt in with `data-toolbar-item`.
 */
export function useRovingToolbar(root: Ref<HTMLElement | null>): { refresh: () => void } {
  let active = 0;

  function items(): HTMLElement[] {
    return root.value ? Array.from(root.value.querySelectorAll<HTMLElement>(ITEM)) : [];
  }

  function refresh() {
    const list = items();
    if (active >= list.length) active = Math.max(0, list.length - 1);
    list.forEach((el, index) => {
      el.tabIndex = index === active ? 0 : -1;
    });
  }

  function focusAt(index: number) {
    const list = items();
    if (list.length === 0) return;
    active = (index + list.length) % list.length;
    refresh();
    list[active]?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    const list = items();
    const current = list.indexOf(event.target as HTMLElement);
    if (current === -1) return;
    const rtl = root.value ? getComputedStyle(root.value).direction === 'rtl' : false;
    const forward = rtl ? 'ArrowLeft' : 'ArrowRight';
    const back = rtl ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forward) focusAt(current + 1);
    else if (event.key === back) focusAt(current - 1);
    else if (event.key === 'Home') focusAt(0);
    else if (event.key === 'End') focusAt(list.length - 1);
    else return;
    event.preventDefault();
  }

  function onFocusin(event: FocusEvent) {
    const index = items().indexOf(event.target as HTMLElement);
    if (index !== -1 && index !== active) {
      active = index;
      refresh();
    }
  }

  onMounted(async () => {
    await nextTick();
    refresh();
    root.value?.addEventListener('keydown', onKeydown);
    root.value?.addEventListener('focusin', onFocusin);
  });
  onBeforeUnmount(() => {
    root.value?.removeEventListener('keydown', onKeydown);
    root.value?.removeEventListener('focusin', onFocusin);
  });

  return { refresh };
}
