import { toastController } from '@ionic/vue';

export type ToastTone = 'success' | 'error' | 'neutral';

/**
 * Bottom toast (`ion-toast`), announced to screen readers by Ionic. Fire-and-forget: flows never wait for a
 * toast, so navigation right after showing one is not held up while it is on screen.
 */
export function useToast() {
  return function present(message: string, tone: ToastTone = 'neutral'): void {
    void toastController
      .create({
        message,
        duration: 3200,
        position: 'bottom',
        cssClass: `mb-toast mb-toast--${tone}`,
      })
      .then((toast) => toast.present());
  };
}
