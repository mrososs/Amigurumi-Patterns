import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

// assets-private/ (git-ignored) is served as the public directory, see docs/design/ASSETS.md
export default defineConfig({
  plugins: [vue()],
  publicDir: resolve(import.meta.dirname, '../../assets-private'),
  server: { port: 4200, strictPort: true, host: true },
  preview: { port: 4200, strictPort: true },
  resolve: { dedupe: ['vue', 'vue-router', 'pinia', '@tanstack/vue-query'] },
  build: { target: 'es2022', sourcemap: true },
  test: { environment: 'happy-dom', include: ['src/**/*.test.ts'], css: false },
});
