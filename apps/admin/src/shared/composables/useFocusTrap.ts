import { nextTick, onBeforeUnmount, watch, type Ref } from 'vue';

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(',');

export function focusableIn(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) => !el.hasAttribute('hidden') && el.getAttribute('aria-hidden') !== 'true',
  );
}

export interface FocusTrapOptions {
  /** Called when Escape is pressed. */
  onEscape?: () => void;
  /** Element to focus first. Defaults to the first focusable element, then the container. */
  initialFocus?: () => HTMLElement | null | undefined;
}

/**
 * Modal behaviour for dialogs and drawers: moves focus in when `active` turns on, keeps Tab inside the container,
 * closes on Escape and returns focus to the element that opened it when `active` turns off.
 */
export function useFocusTrap(
  container: Ref<HTMLElement | null>,
  active: Ref<boolean>,
  options: FocusTrapOptions = {},
): void {
  let opener: HTMLElement | null = null;

  function onKeydown(event: KeyboardEvent) {
    const root = container.value;
    if (!root) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      options.onEscape?.();
      return;
    }
    if (event.key !== 'Tab') return;
    const items = focusableIn(root);
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) {
      event.preventDefault();
      root.focus();
      return;
    }
    const current = document.activeElement;
    if (event.shiftKey && (current === first || current === root)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && current === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function release() {
    document.removeEventListener('keydown', onKeydown, true);
    const target = opener;
    opener = null;
    if (target && document.contains(target)) target.focus();
  }

  watch(
    active,
    async (isActive) => {
      if (isActive) {
        opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        document.addEventListener('keydown', onKeydown, true);
        await nextTick();
        const root = container.value;
        if (!root) return;
        const preferred = options.initialFocus?.();
        const target = preferred ?? focusableIn(root)[0] ?? root;
        target.focus();
      } else {
        release();
      }
    },
    { immediate: true, flush: 'post' },
  );

  onBeforeUnmount(release);
}
