import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';

/**
 * Design-system showcase (`pnpm dev:design`, http://localhost:6006).
 * `assets-private/` (git-ignored client photographs, see docs/design/ASSETS.md) is served as the public directory,
 * so `assets-private/photos/x.jpg` is `/photos/x.jpg`. A fresh clone simply has no files and the fallbacks show.
 * Vitest uses `vitest.config.ts`, not this file.
 */
export default defineConfig({
  plugins: [vue()],
  publicDir: resolve(import.meta.dirname, '../../assets-private'),
  server: { port: 6006, strictPort: true, host: true },
  preview: { port: 6006, strictPort: true },
  resolve: { dedupe: ['vue', 'vue-i18n'] },
  build: { target: 'es2022', outDir: 'dist-showcase', emptyOutDir: true },
});
