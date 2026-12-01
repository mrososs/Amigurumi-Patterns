import { mkdirSync } from 'node:fs';
import { test, type Page, type TestInfo } from '@playwright/test';
import { localeOf, seedPreferences, settle, spaGoto } from '../../helpers/page';

/**
 * Screenshots for the visual audit of the Android layout fixes, with the system bars SIMULATED: a translucent status bar
 * (32px) and a three-button navigation bar (48px) are drawn over the page exactly where Android draws them, and the insets
 * the page would receive are set. Output: tests/e2e/screenshots/fix-native/<SHOTS_DIR or "after">/.
 *
 *   SHOTS_DIR=before|after pnpm exec playwright test specs/mobile/native-layout-shots.spec.ts --project=mobile-390x844-ar
 *
 * Not a test of Android: it shows what the CSS does with those insets. Not run in CI (tagged @shots, runs only on demand).
 */
const OUT = `screenshots/fix-native/${process.env.SHOTS_DIR ?? 'after'}`;
const WIDTHS = [320, 360, 412] as const;
const THEMES = ['light', 'dark'] as const;
const SCREENS = [
  ['home', '/tabs/home'],
  ['explore', '/tabs/explore'],
  ['library', '/tabs/library'],
  ['notes', '/tabs/notes'],
  ['profile', '/tabs/profile'],
  ['settings', '/settings'],
] as const;
const READER = { email: 'demo@amigurumi.test', password: 'demo-password-1' };

async function signIn(page: Page): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[type="email"]').fill(READER.email);
  await page.locator('input[type="password"]').fill(READER.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
}

/** Insets as Android reports them, plus translucent bars drawn where Android draws them. */
async function simulateSystemBars(page: Page): Promise<void> {
  await page.evaluate(() => {
    const root = document.documentElement.style;
    root.setProperty('--ag-safe-top', '32px');
    root.setProperty('--ag-safe-bottom', '48px');
    root.setProperty('--ag-safe-left', '0px');
    root.setProperty('--ag-safe-right', '0px');
    document.getElementById('sim-bars')?.remove();
    const wrap = document.createElement('div');
    wrap.id = 'sim-bars';
    wrap.innerHTML = `
      <div style="position:fixed;inset:0 0 auto 0;height:32px;background:rgba(0,0,0,.18);z-index:99999;pointer-events:none;display:flex;align-items:center;justify-content:space-between;padding:0 12px;font:600 12px sans-serif;color:#fff;direction:ltr"><span>11:33</span><span>●●● 88%</span></div>
      <div style="position:fixed;inset:auto 0 0 0;height:48px;background:rgba(0,0,0,.18);z-index:99999;pointer-events:none;display:flex;align-items:center;justify-content:space-around;font:16px sans-serif;color:#fff;direction:ltr"><span>◁</span><span>○</span><span>□</span></div>`;
    document.body.appendChild(wrap);
  });
}

async function capture(page: Page, testInfo: TestInfo, name: string): Promise<void> {
  await page.waitForTimeout(500);
  await page.screenshot({ path: `${OUT}/${localeOf(testInfo)}-${name}.png`, animations: 'allow' });
}

test('screens at three widths and two themes with simulated system bars @shots', async ({
  page,
}, testInfo) => {
  testInfo.skip(!process.env.SHOTS_DIR, 'on demand only: set SHOTS_DIR=before|after');
  testInfo.skip(testInfo.project.metadata.viewport !== '390x844', 'sizes are set inside the test');
  test.setTimeout(400_000);
  const locale = localeOf(testInfo);
  mkdirSync(OUT, { recursive: true });

  for (const theme of THEMES) {
    await seedPreferences(page, locale, { onboardingSeen: true, theme });
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    for (const width of WIDTHS) {
      await page.setViewportSize({ width, height: 800 });
      await simulateSystemBars(page);
      for (const [name, route] of SCREENS) {
        await spaGoto(page, route);
        await settle(page);
        await capture(page, testInfo, `${String(width)}-${theme}-${name}`);
      }
    }
  }
  // first-run screens (not signed in)
  await seedPreferences(page, locale, { onboardingSeen: false, theme: 'light' });
  await page.setViewportSize({ width: 360, height: 800 });
  for (const [name, route] of [
    ['splash', '/splash'],
    ['onboarding', '/onboarding/1'],
    ['login', '/auth/login'],
  ] as const) {
    await page.goto(route);
    await settle(page);
    await simulateSystemBars(page);
    await capture(page, testInfo, `360-light-${name}`);
  }
});
