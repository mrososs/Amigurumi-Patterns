import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  expectDirection,
  expectNoHorizontalOverflow,
  localeOf,
  seedPreferences,
  settle,
  shot,
  spaGoto,
} from '../../helpers/page';

/** Mock reader shown on the prototype login screen (see MOCK_CREDENTIALS in @amigurumi/api-client/mock). */
const READER = { email: 'demo@amigurumi.test', password: 'demo-password-1' };

async function check(page: Page, testInfo: TestInfo, name: string, fullPage = false) {
  await settle(page);
  await expectDirection(page, localeOf(testInfo));
  await expectNoHorizontalOverflow(page, name);
  await shot(page, testInfo, name, fullPage);
}

test.describe('mobile: first run @visual', () => {
  test('splash, onboarding and sign-in screens', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: false });

    await page.goto('/splash');
    await check(page, testInfo, '01-splash');

    for (const step of [1, 2, 3]) {
      await page.goto(`/onboarding/${step}`);
      await check(page, testInfo, `0${step + 1}-onboarding-${step}`);
    }

    await seedPreferences(page, locale, { onboardingSeen: true });
    for (const [path, name] of [
      ['/auth/login', '05-login'],
      ['/auth/register', '06-register'],
      ['/auth/forgot', '07-forgot'],
      ['/auth/reset', '08-reset'],
    ] as const) {
      await page.goto(path);
      await check(page, testInfo, name);
    }
  });
});

test.describe('mobile: browsing and reading @visual', () => {
  test('home, explore, search, category, reader', async ({ page }, testInfo) => {
    const locale = localeOf(testInfo);
    await seedPreferences(page, locale);

    await page.goto('/tabs/home');
    await expect(page.locator('ion-content').first()).toBeVisible();
    await page.waitForSelector('img, .ag-photo__missing', { timeout: 15_000 });
    await check(page, testInfo, '09-home');

    await spaGoto(page, '/tabs/explore');
    await check(page, testInfo, '10-explore');

    await spaGoto(page, locale === 'ar' ? '/search?q=%D8%A3%D8%B1%D9%86%D8%A8' : '/search?q=bunny');
    await check(page, testInfo, '11-search-results');

    await spaGoto(page, '/tabs/home');
    const firstPattern = page.locator('[href^="/pattern/"]').first();
    await expect(firstPattern).toBeVisible({ timeout: 15_000 });
    await firstPattern.click();
    await page.waitForURL(/\/pattern\//);
    await page.waitForSelector('.ag-article', { timeout: 15_000 });
    await check(page, testInfo, '13-reader-start');

    // scroll through the one continuous article
    const scroller = page.locator('ion-content').last();
    await scroller.evaluate((el) => {
      const host = el as HTMLElement & { getScrollElement?: () => Promise<HTMLElement> };
      return host.getScrollElement?.().then((inner) => {
        inner.scrollTo({ top: inner.scrollHeight / 2 });
      });
    });
    await page.waitForTimeout(400);
    await check(page, testInfo, '14-reader-middle');
    await scroller.evaluate((el) => {
      const host = el as HTMLElement & { getScrollElement?: () => Promise<HTMLElement> };
      return host.getScrollElement?.().then((inner) => {
        inner.scrollTo({ top: inner.scrollHeight });
      });
    });
    await page.waitForTimeout(400);
    await check(page, testInfo, '15-reader-end');
  });
});

test.describe('mobile: signed-in screens @visual', () => {
  test('library, notes, reminders, notifications, profile, settings', async ({
    page,
  }, testInfo) => {
    const locale = localeOf(testInfo);
    await seedPreferences(page, locale);
    await page.goto('/auth/login');
    await page.locator('input[type="email"]').fill(READER.email);
    await page.locator('input[type="password"]').fill(READER.password);
    await page.locator('input[type="password"]').press('Enter');
    await page.waitForURL(/\/tabs\/home/, { timeout: 15_000 });

    for (const [path, name] of [
      ['/tabs/library', '24-library'],
      ['/library/notes', '25-my-notes'],
      ['/reminders', '26-reminders'],
      ['/notifications', '27-notifications'],
      ['/tabs/profile', '28-profile'],
      ['/profile/edit', '29-edit-profile'],
      ['/settings', '30-settings'],
    ] as const) {
      await spaGoto(page, path);
      await page.waitForTimeout(500);
      await check(page, testInfo, name);
    }
  });
});
