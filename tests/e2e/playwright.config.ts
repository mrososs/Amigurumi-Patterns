import { defineConfig } from '@playwright/test';

/**
 * End-to-end and visual tests, always against the MOCK API (VITE_API_MODE=mock), so no backend is needed.
 *
 * Browser: the system Microsoft Edge / Google Chrome (`E2E_CHANNEL`, default `msedge`), so nothing is downloaded.
 * CI can set `E2E_CHANNEL=chromium` after `playwright install chromium`.
 *
 * Viewports requested by the project:
 *   mobile    360×800, 390×844, 412×915, 430×932
 *   dashboard 1280, 1440
 * Each runs in Arabic (RTL) and English (LTR).
 */
export const MOBILE_VIEWPORTS = [
  { name: '360x800', width: 360, height: 800 },
  { name: '390x844', width: 390, height: 844 },
  { name: '412x915', width: 412, height: 915 },
  { name: '430x932', width: 430, height: 932 },
] as const;

export const DESKTOP_VIEWPORTS = [
  { name: '1280', width: 1280, height: 900 },
  { name: '1440', width: 1440, height: 1000 },
] as const;

const channel = process.env.E2E_CHANNEL ?? 'msedge';
const LOCALES = ['ar', 'en'] as const;

const mobileProjects = MOBILE_VIEWPORTS.flatMap((vp) =>
  LOCALES.map((locale) => ({
    name: `mobile-${vp.name}-${locale}`,
    testMatch: /mobile\/.*\.spec\.ts/,
    use: {
      baseURL: 'http://localhost:8100',
      channel,
      viewport: { width: vp.width, height: vp.height },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      locale: locale === 'ar' ? 'ar-SA' : 'en-US',
    },
    metadata: { locale, viewport: vp.name },
  })),
);

const desktopProjects = DESKTOP_VIEWPORTS.flatMap((vp) =>
  LOCALES.map((locale) => ({
    name: `admin-${vp.name}-${locale}`,
    testMatch: /admin\/.*\.spec\.ts/,
    use: {
      baseURL: 'http://localhost:4200',
      channel,
      viewport: { width: vp.width, height: vp.height },
      locale: locale === 'ar' ? 'ar-SA' : 'en-US',
    },
    metadata: { locale, viewport: vp.name },
  })),
);

export default defineConfig({
  testDir: './specs',
  outputDir: './test-results',
  reporter: [['list'], ['html', { outputFolder: './playwright-report', open: 'never' }]],
  timeout: 120_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : undefined,
  expect: { toHaveScreenshot: { maxDiffPixelRatio: 0.02 } },
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [...mobileProjects, ...desktopProjects],
  webServer: [
    {
      command: 'pnpm --filter @amigurumi/mobile dev',
      url: 'http://localhost:8100',
      reuseExistingServer: true,
      env: { VITE_API_MODE: 'mock' },
      cwd: '../..',
    },
    {
      command: 'pnpm --filter @amigurumi/admin dev',
      url: 'http://localhost:4200',
      reuseExistingServer: true,
      env: { VITE_API_MODE: 'mock' },
      cwd: '../..',
    },
  ],
});
