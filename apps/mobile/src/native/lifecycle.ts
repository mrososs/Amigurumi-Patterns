/**
 * App lifecycle (foreground / background).
 *
 * REAL IMPLEMENTATION (later task, tested on a device): Capacitor `App.addListener('pause' | 'resume')` so that
 * the reader can flush the reading position when Android sends the app to the background (which may precede the
 * process being killed).
 *
 * The web fallback maps the Page Visibility API (`visibilitychange`) and `pagehide`, which is what browsers and the
 * Ionic dev server provide. It is fully functional, not a stub.
 */
export interface AppLifecycle {
  /** Called when the app goes to the background / the page is hidden. Returns the unsubscribe function. */
  onPause(listener: () => void): () => void;
  /** Called when the app returns to the foreground. Returns the unsubscribe function. */
  onResume(listener: () => void): () => void;
}

export function createWebLifecycle(doc: Document = document): AppLifecycle {
  const win = doc.defaultView;

  function listen(
    pick: (visible: boolean) => boolean,
    pageEvent: 'pagehide' | undefined,
    listener: () => void,
  ): () => void {
    const onVisibility = () => {
      if (pick(doc.visibilityState === 'visible')) listener();
    };
    doc.addEventListener('visibilitychange', onVisibility);
    const onPage = () => {
      listener();
    };
    if (pageEvent) win?.addEventListener(pageEvent, onPage);
    return () => {
      doc.removeEventListener('visibilitychange', onVisibility);
      if (pageEvent) win?.removeEventListener(pageEvent, onPage);
    };
  }

  return {
    onPause: (listener) => listen((visible) => !visible, 'pagehide', listener),
    onResume: (listener) => listen((visible) => visible, undefined, listener),
  };
}
