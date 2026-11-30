import { defineConfig } from '@playwright/test';

/**
 * LIVE tests: the apps talk to a REAL API, never the mock.
 *
 *   E2E_TARGET=local    (default) a local Worker on :8787 (`pnpm --filter @amigurumi/api dev`) with seeded data
 *   E2E_TARGET=staging  the deployed Cloudflare staging Worker
 *
 *   pnpm --filter @amigurumi/e2e exec playwright test -c playwright.live.config.ts
 *   E2E_TARGET=staging pnpm --filter @amigurumi/e2e exec playwright test -c playwright.live.config.ts --project=live-reader-en
 *
 * Tests run serially: registration and login are rate limited (staging: 5 registrations per hour per IP), and tests
 * create and delete real records. The dev servers are started here (never reused) so they are guaranteed to run
 * in the matching API mode.
 *
 * Admin on staging: the session cookie is `SameSite=Strict`, so the dashboard reaches the API through its own origin
 * (dev proxy `ADMIN_API_PROXY_TARGET`), see apps/admin/vite.config.ts.
 */
const target = process.env.E2E_TARGET === 'staging' ? 'staging' : 'local';
const API = {
  local: process.env.E2E_LOCAL_API ?? 'http://localhost:8788',
  staging: 'https://amigurumi-api-staging.amigurumi-patterns.workers.dev',
}[target];
const channel = process.env.E2E_CHANNEL ?? 'msedge';
const LOCALES = ['ar', 'en'] as const;

export default defineConfig({
  testDir: './specs/live',
  outputDir: './test-results-live',
  reporter: [
    ['list'],
    ['html', { outputFolder: './playwright-report-live', open: 'never' }],
    ['json', { outputFile: './live-results.json' }],
  ],
  timeout: 240_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    ...LOCALES.map((locale) => ({
      name: `live-reader-${locale}`,
      testMatch: /reader-.*\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:8100',
        channel,
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        locale: locale === 'ar' ? 'ar-SA' : 'en-US',
      },
      metadata: { locale, viewport: '390x844', target },
    })),
    ...LOCALES.map((locale) => ({
      name: `live-admin-${locale}`,
      testMatch: /admin-.*\.spec\.ts/,
      use: {
        baseURL: 'http://localhost:4200',
        channel,
        viewport: { width: 1440, height: 1000 },
        locale: locale === 'ar' ? 'ar-SA' : 'en-US',
      },
      metadata: { locale, viewport: '1440', target },
    })),
  ],
  webServer: [
    {
      command: 'pnpm --filter @amigurumi/mobile dev',
      url: 'http://localhost:8100',
      reuseExistingServer: false,
      env: { VITE_API_MODE: target, VITE_API_BASE_URL: API },
      cwd: '../..',
      timeout: 120_000,
    },
    {
      command: 'pnpm --filter @amigurumi/admin dev',
      url: 'http://localhost:4200',
      reuseExistingServer: false,
      env:
        target === 'staging'
          ? {
              VITE_API_MODE: 'staging',
              VITE_API_BASE_URL: 'http://localhost:4200',
              ADMIN_API_PROXY_TARGET: API,
            }
          : { VITE_API_MODE: 'local', VITE_API_BASE_URL: API },
      cwd: '../..',
      timeout: 120_000,
    },
  ],
});
