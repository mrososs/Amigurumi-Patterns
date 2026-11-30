import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

/**
 * `assets-private/` (git-ignored client photographs and brand files, see docs/design/ASSETS.md) is served as the
 * public directory, so `assets-private/photos/x.jpg` is `/photos/x.jpg`. A fresh clone simply has no files.
 */
export default defineConfig({
  plugins: [vue()],
  publicDir: resolve(import.meta.dirname, '../../assets-private'),
  server: { port: 8100, strictPort: true, host: true },
  preview: { port: 8100, strictPort: true },
  resolve: { dedupe: ['vue', 'vue-router', 'pinia', '@tanstack/vue-query'] },
  build: { target: 'es2022', sourcemap: true },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
    css: false,
  },
});
