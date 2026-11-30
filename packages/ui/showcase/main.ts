import '@amigurumi/design-tokens/tokens.css';
import '@amigurumi/article-renderer/article.css';
import '../src/ui.css';
import './showcase.css';
import { createApp } from 'vue';
import App from './App.vue';
import { startRouter } from './router.ts';

startRouter();
createApp(App).mount('#app');
