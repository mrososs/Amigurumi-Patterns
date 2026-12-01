import { App as CapacitorApp, type BackButtonListenerEvent } from '@capacitor/app';
import { Capacitor, type PluginListenerHandle } from '@capacitor/core';
import { closeTopBackClosable } from './backRegistry.ts';
import { createBackHandler, type BackDeps } from './backNavigation.ts';
import { dismissTopOverlay } from './overlays.ts';

/**
 * Android hardware Back button. Capacitor core has no back handling of its own: the activity's default is to finish. The
 * `@capacitor/app` plugin turns Back into a `backButton` event for JavaScript once a listener exists (and fires the DOM
 * `backbutton` event), and then it is up to the app, including leaving (`App.exitApp()`). This registers that ONE listener.
 *
 * Ionic's own hardware-back handling is switched off in `main.ts` (`hardwareBackButton: false`), because it listens to the
 * same DOM event and would close an overlay a second time, or race this handler. `overlays.ts` does its job here.
 */

/** The part of `@capacitor/app` this needs, so tests can pass a fake. */
export interface BackButtonSource {
  addListener(
    event: 'backButton',
    listener: (event: BackButtonListenerEvent) => void,
  ): Promise<Pick<PluginListenerHandle, 'remove'>>;
}

export interface AndroidBackOptions {
  /** Defaults to `Capacitor.isNativePlatform()`: in a browser nothing is registered and the browser's own history works. */
  isNative?: () => boolean;
  source?: BackButtonSource;
  /** Everything the handler needs from the app; the overlay and temporary-UI closers default to the real ones. */
  deps: Omit<BackDeps, 'closeOverlay' | 'closeTemporaryUi'> &
    Partial<Pick<BackDeps, 'closeOverlay' | 'closeTemporaryUi'>>;
}

interface Registration {
  remove: () => Promise<void>;
}

let registration: Promise<Registration> | null = null;

/**
 * Registers the Back handler. Safe to call any number of times (start-up, hot reload, a remount): only the first call
 * registers, later calls return the same registration. Returns false when nothing is registered (not a native app).
 */
export function installAndroidBack(options: AndroidBackOptions): Promise<boolean> {
  const isNative = options.isNative ?? (() => Capacitor.isNativePlatform());
  if (!isNative()) return Promise.resolve(false);
  // Set synchronously, before the first await, so two calls in the same tick cannot both register.
  registration ??= register(options);
  return registration.then(
    () => true,
    () => {
      registration = null;
      return false;
    },
  );
}

async function register(options: AndroidBackOptions): Promise<Registration> {
  const handle = createBackHandler({
    closeOverlay: () => dismissTopOverlay(),
    closeTemporaryUi: () => closeTopBackClosable(),
    ...options.deps,
  });
  const source = options.source ?? CapacitorApp;
  const listener = await source.addListener('backButton', () => {
    handle();
  });
  return { remove: () => listener.remove() };
}

/** Removes the listener (hot-module replacement, tests). A later `installAndroidBack` registers again. */
export async function uninstallAndroidBack(): Promise<void> {
  const current = registration;
  registration = null;
  if (current) await (await current).remove();
}
