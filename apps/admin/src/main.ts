import { createApp } from 'vue';
import { createPinia } from 'pinia';

import '@amigurumi/design-tokens/tokens.css';
import '@amigurumi/ui/ui.css';
import '@amigurumi/article-renderer/article.css';
import './theme/base.css';
import './shared/styles/admin.css';

import { createAppI18n } from '@amigurumi/localization';
import { watch } from 'vue';
import App from './App.vue';
import { installApi } from './app/api.ts';
import { createAppRouter } from './app/router.ts';
import { createSessionExpiryHandler, setUnauthorizedHandler } from './app/session-expiry.ts';
import { useAdminPreferencesStore } from './stores/preferences.ts';

async function bootstrap() {
  const app = createApp(App);
  const pinia = createPinia();
  app.use(pinia);

  const preferences = useAdminPreferencesStore(pinia);
  const i18n = createAppI18n(preferences.locale);
  preferences.bindDocument();
  watch(
    () => preferences.locale,
    (locale) => {
      i18n.global.locale.value = locale;
    },
  );

  const { client, queryClient } = await installApi(app);
  const router = createAppRouter(client);
  setUnauthorizedHandler(createSessionExpiryHandler(router, queryClient));

  app.use(i18n);
  app.use(router);
  await router.isReady();
  app.mount('#app');
}

void bootstrap();
