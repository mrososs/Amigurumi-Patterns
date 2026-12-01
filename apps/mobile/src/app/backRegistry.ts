/**
 * Things the Android Back button should close BEFORE it navigates, that Ionic does not know about: the reader's selection
 * toolbar and search marks, the Explore search text, our own plain-markup dialogs. Ionic overlays (`ion-modal` sheets,
 * alerts, action sheets) are NOT registered here: `overlays.ts` finds them in the DOM.
 *
 * A closable returns true when it used the press. The most recently registered one is asked first (the newest UI is on
 * top). Components register through `useBackClosable` so they unregister themselves.
 */
export type BackClosable = () => boolean;

const closables: BackClosable[] = [];

/** Adds a closable and returns its (idempotent) unregister function. */
export function registerBackClosable(closable: BackClosable): () => void {
  closables.push(closable);
  return () => {
    const index = closables.lastIndexOf(closable);
    if (index !== -1) closables.splice(index, 1);
  };
}

/** Asks the newest closable first; the first one that used the press ends it. */
export function closeTopBackClosable(): boolean {
  for (let index = closables.length - 1; index >= 0; index -= 1) {
    const closable = closables[index];
    if (closable?.()) return true;
  }
  return false;
}

/** How many closables are registered (tests). */
export function backClosableCount(): number {
  return closables.length;
}

/** Drops every closable (tests). */
export function clearBackClosables(): void {
  closables.length = 0;
}
