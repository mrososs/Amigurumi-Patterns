import { createApp } from 'vue';
import { IonicVue } from '@ionic/vue';
import { createPinia } from 'pinia';

import '@ionic/vue/css/core.css';
import '@ionic/vue/css/normalize.css';
import '@ionic/vue/css/structure.css';
import '@ionic/vue/css/typography.css';
import '@ionic/vue/css/padding.css';
import '@ionic/vue/css/flex-utils.css';
import '@ionic/vue/css/display.css';
import '@amigurumi/design-tokens/tokens.css';
import '@amigurumi/ui/ui.css';
import '@amigurumi/article-renderer/article.css';
import './theme/ionic.css';
import './shared/components/shared.css';

import { createAppI18n } from '@amigurumi/localization';
import App from './App.vue';
import { createTokenStore, installApi } from './app/api.ts';
import { createAppRouter } from './app/router.ts';
import { createSessionLifecycle } from './app/sessionLifecycle.ts';
import { createSessionRestore, provideSessionRestore } from './app/sessionRestore.ts';
import { startAndroidBack } from './app/startAndroidBack.ts';
import { useNative } from './native/index.ts';
import { usePreferencesStore } from './stores/preferences.ts';
import { useRestoreStore } from './stores/sessionRestore.ts';
import { useSessionStore } from './stores/session.ts';
import { watch } from 'vue';

async function bootstrap() {
  const app = createApp(App);
  const pinia = createPinia();
  app.use(pinia);

  const preferences = usePreferencesStore(pinia);
  const i18n = createAppI18n(preferences.locale);
  preferences.bindDocument();
  watch(
    () => preferences.locale,
    (locale) => {
      i18n.global.locale.value = locale;
    },
  );

  // The refresh token lives in secure storage (Android Keystore in the app, memory on the web), never in browser storage.
  const secure = useNative().secureSession;
  const tokens = createTokenStore(secure);
  const lifecycle = createSessionLifecycle({ tokens, secure });
  const installed = await installApi(app, {
    tokens,
    onSessionLost: () => {
      lifecycle.onSessionLost();
    },
    onSignIn: (event) => {
      lifecycle.onSignIn(event);
    },
  });

  const session = useSessionStore(pinia);
  const restoreState = useRestoreStore(pinia);
  const restore = createSessionRestore({
    tokens,
    client: installed.client,
    session,
    onboarding: preferences,
    progress: restoreState,
  });
  // Every navigation guard waits until the reader is known to be signed in or out, so the first screen is the right one.
  const router = createAppRouter({ whenSessionKnown: restore.settled });
  lifecycle.bind({ router, session, queryClient: installed.queryClient });
  provideSessionRestore(app, restore);

  // Reads secure storage BEFORE the first navigation. A stored session is then verified in the background while the
  // app shows its splash (`SessionRestoreGate`), not the sign-in screen.
  await restore.start();

  // `md` mode everywhere: one consistent Material look, independent of the device.
  // Ionic's own hardware-back handling is off: `app/androidBack.ts` is the one place that handles Android Back (it also closes
  // Ionic overlays), so a press is never handled twice.
  app.use(IonicVue, { mode: 'md', rippleEffect: true, hardwareBackButton: false });
  app.use(i18n);
  app.use(router);
  void startAndroidBack({ app, router, exitHint: () => i18n.global.t('app.pressBackAgain') });

  // Without a stored session the first screen is ready within a moment; with one it may wait on the network, so mount now.
  if (restoreState.phase === 'ready') await router.isReady();
  app.mount('#app');
}

void bootstrap();
