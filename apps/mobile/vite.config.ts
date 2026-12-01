import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Release builds (`MOBILE_RELEASE_BUILD=1`) must not ship the whole private asset folder: it holds client photographs that are
 * only for mock-mode development. They copy just the allow-listed folders into the output instead, and omit source maps.
 */
const releaseBuild = process.env.MOBILE_RELEASE_BUILD === '1';
const releaseFolders = ['brand', 'onboarding'];
const copyReleaseAssets: Plugin = {
  name: 'copy-release-assets',
  apply: 'build',
  writeBundle() {
    if (!releaseBuild) return;
    for (const folder of releaseFolders) {
      const from = resolve(import.meta.dirname, '../../assets-private', folder);
      if (existsSync(from))
        cpSync(from, resolve(import.meta.dirname, 'dist', folder), { recursive: true });
    }
  },
};

/**
 * `assets-private/` (git-ignored client photographs and brand files, see docs/design/ASSETS.md) is served as the
 * public directory, so `assets-private/photos/x.jpg` is `/photos/x.jpg`. A fresh clone simply has no files.
 */
export default defineConfig({
  plugins: [vue(), copyReleaseAssets],
  publicDir: releaseBuild ? false : resolve(import.meta.dirname, '../../assets-private'),
  server: { port: 8100, strictPort: true, host: true },
  preview: { port: 8100, strictPort: true },
  resolve: { dedupe: ['vue', 'vue-router', 'pinia', '@tanstack/vue-query'] },
  build: { target: 'es2022', sourcemap: !releaseBuild },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
    css: false,
  },
});
