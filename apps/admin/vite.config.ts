import { cpSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import vue from '@vitejs/plugin-vue';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/**
 * Release builds (`ADMIN_RELEASE_BUILD=1`) must not ship the whole private asset folder: it holds client photographs that are
 * only for mock-mode development. They copy just the allow-listed folders into the output instead, and omit source maps.
 */
const releaseBuild = process.env.ADMIN_RELEASE_BUILD === '1';
const releaseFolders = ['brand'];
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
 * Same-origin development proxy for the real API.
 *
 * Administrator sessions are `__Host-` cookies with `SameSite=Strict`, so the browser only sends them to the origin
 * that set them. With the dashboard on `localhost:4200` and a staging API on `workers.dev` that is a different site, and
 * the login would silently never persist. Setting `ADMIN_API_PROXY_TARGET` makes this dev server forward `/api/*` to
 * that origin, so the browser only ever talks to `localhost:4200`:
 *
 *   ADMIN_API_PROXY_TARGET=https://amigurumi-api-staging.amigurumi-patterns.workers.dev
 *   VITE_API_MODE=staging  VITE_API_BASE_URL=http://localhost:4200
 *
 * The browser's `Origin` header is forwarded unchanged (it is on the API's allow-list), nothing about the API's CSRF or
 * CORS rules is relaxed, and no cookie is ever stored outside the browser's cookie jar. The production equivalent is the
 * admin proxy Worker (service binding, `/api/*` passthrough) in `infrastructure/cloudflare/admin-proxy`.
 */
const proxyTarget = process.env.ADMIN_API_PROXY_TARGET;

// assets-private/ (git-ignored) is served as the public directory, see docs/design/ASSETS.md
export default defineConfig({
  plugins: [vue(), copyReleaseAssets],
  publicDir: releaseBuild ? false : resolve(import.meta.dirname, '../../assets-private'),
  server: {
    port: 4200,
    strictPort: true,
    host: true,
    ...(proxyTarget
      ? {
          proxy: {
            '/api': { target: proxyTarget, changeOrigin: true, secure: true },
          },
        }
      : {}),
  },
  preview: { port: 4200, strictPort: true },
  resolve: { dedupe: ['vue', 'vue-router', 'pinia', '@tanstack/vue-query'] },
  build: { target: 'es2022', sourcemap: !releaseBuild },
  test: { environment: 'happy-dom', include: ['src/**/*.test.ts'], css: false },
});
