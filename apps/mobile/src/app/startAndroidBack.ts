import { App as CapacitorApp } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { useIonRouter } from '@ionic/vue';
import type { App } from 'vue';
import type { Router } from 'vue-router';
import { installAndroidBack } from './androidBack.ts';
import { EXIT_WINDOW_MS } from './backNavigation.ts';
import { useToast } from '../shared/components/useToast.ts';
import { usePreferencesStore } from '../stores/preferences.ts';
import { useRestoreStore } from '../stores/sessionRestore.ts';

export interface StartAndroidBackOptions {
  app: App;
  router: Router;
  /** The localized "Press back again to exit". */
  exitHint: () => string;
}

/**
 * Connects the Back handler to the running app: the router (the Ionic router answers "is there a page behind?" and goes
 * back, so guards and `ionViewWillLeave` run), the restore and preference stores, the toast, and `App.exitApp()`. Call it
 * once, after `app.use(router)` and `app.use(IonicVue)`. A browser gets nothing registered (see `installAndroidBack`).
 */
export function startAndroidBack({
  app,
  router,
  exitHint,
}: StartAndroidBackOptions): Promise<boolean> {
  // The browser keeps its normal history back: build and register nothing.
  if (!Capacitor.isNativePlatform()) return Promise.resolve(false);
  // `useIonRouter` injects the router plugin's `navManager`, which exists once the router is installed in the app.
  const ionRouter = app.runWithContext(() => useIonRouter());
  const restore = useRestoreStore();
  const preferences = usePreferencesStore();
  const toast = useToast();

  return installAndroidBack({
    deps: {
      restorePhase: () => restore.phase,
      currentPath: () => router.currentRoute.value.path,
      onboardingSeen: () => preferences.onboardingSeen,
      canGoBack: () => ionRouter.canGoBack(),
      goBack: () => {
        ionRouter.back();
      },
      replace: (path, direction) => {
        ionRouter.navigate(path, direction, 'replace');
      },
      showExitHint: () => {
        toast(exitHint(), 'neutral', EXIT_WINDOW_MS);
      },
      exitApp: () => {
        void CapacitorApp.exitApp();
      },
      now: () => Date.now(),
    },
  });
}
