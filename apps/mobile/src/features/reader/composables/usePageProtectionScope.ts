import { ref, type Ref } from 'vue';
import { onIonViewDidLeave, onIonViewWillEnter } from '@ionic/vue';
import { useProtectedScope } from '../../../native/useProtection.ts';

/**
 * Holds a content-protection scope for as long as an Ionic page is on screen, on top of the router's `route` scope.
 *
 * Why both: the router releases its scope as soon as the new route is current, but the page that is being left is still
 * visible (sliding out) for the length of the transition. This scope is released in `ionViewDidLeave`, after the
 * transition ended and the page is no longer shown, so the native flag never drops while protected content is still
 * visible. Ionic also keeps the page mounted while others are in front of it, which is why this follows the page's own
 * enter/leave events and not the component's lifetime.
 */
export function usePageProtectionScope(owner: string): Ref<boolean> {
  const visible = ref(true);
  useProtectedScope(owner, visible);
  onIonViewWillEnter(() => {
    visible.value = true;
  });
  onIonViewDidLeave(() => {
    visible.value = false;
  });
  return visible;
}
