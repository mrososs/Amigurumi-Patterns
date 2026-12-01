/**
 * The Ionic overlay that is on top of the screen, found the way `@ionic/core` finds it for its own hardware-back handling
 * (the last presented overlay in the DOM). Toasts are skipped: they never take the press, and one on screen must not
 * stop Back from closing the sheet under it.
 *
 * `ion-modal` (our `BottomSheet`, `FilterSheet`, `ReadingPrefsSheet`), `ion-alert`, `ion-action-sheet` and `ion-popover`
 * are all closed here with the same `backdrop` role as a tap outside, so `@did-dismiss` handlers (which flip the
 * component's `open` state) run as they do for any other way of closing. An overlay with `backdropDismiss: false` (a
 * loading spinner, a choice that must be made) still uses up the press: Back does nothing instead of navigating away.
 */
const OVERLAY_SELECTOR = 'ion-alert,ion-action-sheet,ion-loading,ion-modal,ion-popover';

interface IonOverlayElement extends HTMLElement {
  overlayIndex?: number;
  backdropDismiss?: boolean;
  dismiss?: (data?: unknown, role?: string) => Promise<boolean>;
}

/** The presented overlay on top, if any. */
export function topOverlay(doc: Document = document): IonOverlayElement | undefined {
  const presented = Array.from(doc.querySelectorAll<IonOverlayElement>(OVERLAY_SELECTOR)).filter(
    (overlay) => (overlay.overlayIndex ?? 0) > 0 && !overlay.classList.contains('overlay-hidden'),
  );
  return presented[presented.length - 1];
}

/** Closes the top overlay. True when there was one, whether or not it could be dismissed. */
export function dismissTopOverlay(doc: Document = document): boolean {
  const overlay = topOverlay(doc);
  if (!overlay) return false;
  if (overlay.backdropDismiss !== false && typeof overlay.dismiss === 'function') {
    // Not awaited: a `canDismiss` guard may ask the reader something, and Back must not wait on the answer.
    void overlay.dismiss(undefined, 'backdrop').catch(() => false);
  }
  return true;
}
