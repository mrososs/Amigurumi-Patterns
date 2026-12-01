import { toastController } from '@ionic/vue';

export type ToastTone = 'success' | 'error' | 'neutral';

const DEFAULT_DURATION_MS = 3200;

/**
 * Bottom toast (`ion-toast`), announced to screen readers by Ionic. Fire-and-forget: flows never wait for a
 * toast, so navigation right after showing one is not held up while it is on screen.
 */
export function useToast() {
  return function present(
    message: string,
    tone: ToastTone = 'neutral',
    duration = DEFAULT_DURATION_MS,
  ): void {
    void toastController
      .create({
        message,
        duration,
        position: 'bottom',
        cssClass: `mb-toast mb-toast--${tone}`,
      })
      .then((toast) => toast.present());
  };
}
