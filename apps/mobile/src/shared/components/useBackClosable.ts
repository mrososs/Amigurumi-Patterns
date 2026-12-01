import { onBeforeUnmount, ref, watchEffect } from 'vue';
import { onIonViewWillEnter, onIonViewWillLeave } from '@ionic/vue';
import { registerBackClosable } from '../../app/backRegistry.ts';

export interface BackClosableOptions {
  /**
   * Set for a page component. Ionic keeps pages in the stack after they are left, so a page's closable must only count while
   * the page is the visible one (it is switched off in `ionViewWillLeave` and back on in `ionViewWillEnter`). Components
   * inside a page leave it off: they unmount or close with their own state.
   */
  page?: boolean;
}

/**
 * Lets the Android Back button close something this component owns before it navigates anywhere: while `isOpen()` is true,
 * Back calls `close()` and nothing else happens for that press. Registers and unregisters itself.
 *
 * `close` may also decline (a dialog that cannot be dismissed): an empty `close` still uses the press, so Back does not
 * navigate away from a choice the reader has to make.
 */
export function useBackClosable(
  isOpen: () => boolean,
  close: () => void,
  options: BackClosableOptions = {},
): void {
  const visible = ref(true);
  if (options.page === true) {
    onIonViewWillEnter(() => {
      visible.value = true;
    });
    onIonViewWillLeave(() => {
      visible.value = false;
    });
  }

  let unregister: (() => void) | null = null;
  const stop = watchEffect(() => {
    const wanted = isOpen() && visible.value;
    if (wanted && unregister === null) {
      unregister = registerBackClosable(() => {
        if (!isOpen() || !visible.value) return false;
        close();
        return true;
      });
    } else if (!wanted && unregister !== null) {
      unregister();
      unregister = null;
    }
  });

  onBeforeUnmount(() => {
    stop();
    unregister?.();
    unregister = null;
  });
}
