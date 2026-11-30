import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue';
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router';

export interface LeaveGuard {
  /** Router guard result: `true` to leave, `false` to stay. Asks the user only when there is something to lose. */
  check: () => Promise<boolean>;
  /** Handler for `beforeunload` (browser tab close / reload). */
  beforeUnload: (event: BeforeUnloadEvent) => void;
}

/** Pure core, so the behaviour is testable without a router or a DOM. */
export function createLeaveGuard(options: {
  isDirty: () => boolean;
  confirmLeave: () => Promise<boolean>;
}): LeaveGuard {
  return {
    check: async () => (options.isDirty() ? await options.confirmLeave() : true),
    beforeUnload: (event) => {
      if (!options.isDirty()) return;
      // Browsers show their own generic text; setting returnValue is what triggers the prompt.
      event.preventDefault();
      // eslint-disable-next-line @typescript-eslint/no-deprecated -- older browsers only prompt when returnValue is set
      event.returnValue = '';
    },
  };
}

/**
 * Unsaved-changes protection: a router guard (opens a confirmation dialog) plus `beforeunload`.
 * `dialogOpen` / `answer` drive the dialog; the promise from `confirmLeave` resolves when the user chooses.
 */
export function useLeaveGuard(isDirty: () => boolean): {
  dialogOpen: Ref<boolean>;
  answer: (leave: boolean) => void;
} {
  const dialogOpen = ref(false);
  let resolver: ((leave: boolean) => void) | null = null;

  const guard = createLeaveGuard({
    isDirty,
    confirmLeave: () =>
      new Promise<boolean>((resolve) => {
        resolver?.(false);
        resolver = resolve;
        dialogOpen.value = true;
      }),
  });

  function answer(leave: boolean) {
    dialogOpen.value = false;
    resolver?.(leave);
    resolver = null;
  }

  onBeforeRouteLeave(() => guard.check());
  // Opening another pattern reuses this page, which is an update rather than a leave.
  onBeforeRouteUpdate(() => guard.check());
  onMounted(() => {
    window.addEventListener('beforeunload', guard.beforeUnload);
  });
  onBeforeUnmount(() => {
    window.removeEventListener('beforeunload', guard.beforeUnload);
    resolver?.(false);
    resolver = null;
  });

  return { dialogOpen, answer };
}
