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
import { installApi } from './app/api.ts';
import { createAppRouter } from './app/router.ts';
import { handleSessionLost } from './features/auth/composables/sessionLost.ts';
import { usePreferencesStore } from './stores/preferences.ts';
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

  const router = createAppRouter();
  let clearCache = () => undefined;
  const installed = await installApi(app, {
    onSessionLost: () => {
      void handleSessionLost(router, useSessionStore(pinia), () => {
        clearCache();
      });
    },
  });
  clearCache = () => {
    installed.queryClient.clear();
  };

  // `md` mode everywhere: one consistent Material look, independent of the device.
  app.use(IonicVue, { mode: 'md', rippleEffect: true });
  app.use(i18n);
  app.use(router);

  await router.isReady();
  app.mount('#app');
}

void bootstrap();
