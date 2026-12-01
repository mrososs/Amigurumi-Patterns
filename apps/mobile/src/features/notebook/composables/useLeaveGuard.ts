import { ref } from 'vue';
import { onBeforeRouteLeave } from 'vue-router';

/**
 * Asks before the reader leaves a screen with unsaved changes. Wire `open`, `stay` and `leave` to a confirmation
 * dialog: navigation waits for the answer (`stay` cancels it, `leave` lets it through).
 */
export function useLeaveGuard(hasUnsavedChanges: () => boolean) {
  const open = ref(false);
  let answer: ((leave: boolean) => void) | null = null;

  function settle(leave: boolean): void {
    open.value = false;
    const resolve = answer;
    answer = null;
    resolve?.(leave);
  }

  onBeforeRouteLeave(() => {
    if (!hasUnsavedChanges()) return true;
    return new Promise<boolean>((resolve) => {
      // A second navigation while the dialog is open counts as "stay" for the first one.
      answer?.(false);
      answer = resolve;
      open.value = true;
    });
  });

  return {
    open,
    stay: () => {
      settle(false);
    },
    leave: () => {
      settle(true);
    },
  };
}
