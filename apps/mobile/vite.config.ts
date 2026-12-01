import { cpSync, existsSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { RELEASE_FOLDERS, RELEASE_PHOTOS } from './src/app/releaseAssets.ts';

/**
 * Release builds (`MOBILE_RELEASE_BUILD=1`) must not ship the whole private asset folder: it holds client photographs that are
 * only for mock-mode development. They copy just the allow-listed folders into the output instead, and omit source maps.
 */
const releaseBuild = process.env.MOBILE_RELEASE_BUILD === '1';
// The lists live in src/app/releaseAssets.ts, where a test checks that they cover everything the app renders.
const copyReleaseAssets: Plugin = {
  name: 'copy-release-assets',
  apply: 'build',
  writeBundle() {
    if (!releaseBuild) return;
    const source = resolve(import.meta.dirname, '../../assets-private');
    const target = resolve(import.meta.dirname, 'dist');
    for (const folder of RELEASE_FOLDERS) {
      const from = resolve(source, folder);
      if (existsSync(from)) cpSync(from, resolve(target, folder), { recursive: true });
    }
    for (const file of RELEASE_PHOTOS) {
      const from = resolve(source, 'photos', file);
      if (existsSync(from)) {
        mkdirSync(resolve(target, 'photos'), { recursive: true });
        cpSync(from, resolve(target, 'photos', file));
      }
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
  resolve: {
    dedupe: ['vue', 'vue-router', 'pinia', '@tanstack/vue-query'],
    // A release build has no mock API at all (it could only ever be dead code, with sample data): the one place that
    // loads it gets a stub that throws, so a misconfigured build fails loudly instead of showing mock content.
    alias: releaseBuild
      ? [
          {
            find: /^\.\/mock\/index\.ts$/,
            replacement: resolve(import.meta.dirname, 'src/app/mockDisabled.ts'),
          },
        ]
      : [],
  },
  build: { target: 'es2022', sourcemap: !releaseBuild },
  test: {
    environment: 'happy-dom',
    include: ['src/**/*.test.ts'],
    setupFiles: ['./src/test-setup.ts'],
    css: false,
  },
});
