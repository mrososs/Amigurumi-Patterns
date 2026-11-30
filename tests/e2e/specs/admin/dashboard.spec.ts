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

/** Mock administrators (see MOCK_CREDENTIALS in @amigurumi/api-client/mock). */
const OWNER = { email: 'owner@amigurumi.test', password: 'admin-password-1' };

async function signIn(page: Page, testInfo: TestInfo) {
  await seedPreferences(page, localeOf(testInfo));
  await page.goto('/login');
  await settle(page);
  await expectDirection(page, localeOf(testInfo));
  await expectNoHorizontalOverflow(page, 'login');
  await shot(page, testInfo, '01-login', true);
  await page.locator('input[type="email"]').fill(OWNER.email);
  await page.locator('input[type="password"]').fill(OWNER.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL(/\/overview/, { timeout: 15_000 });
}

async function check(page: Page, testInfo: TestInfo, name: string) {
  await page.waitForTimeout(600);
  await settle(page);
  await expectDirection(page, localeOf(testInfo));
  await expectNoHorizontalOverflow(page, name);
  await shot(page, testInfo, name, true);
}

test.describe('admin dashboard @visual', () => {
  test('every screen', async ({ page }, testInfo) => {
    await signIn(page, testInfo);
    await check(page, testInfo, '02-overview');

    for (const [path, name] of [
      ['/patterns', '03-patterns'],
      ['/categories', '06-categories'],
      ['/media', '07-media'],
      ['/users', '08-users'],
      ['/notifications', '09-notifications'],
      ['/analytics', '10-analytics'],
      ['/advertising', '11-advertising'],
      ['/settings', '12-settings'],
    ] as const) {
      await spaGoto(page, path);
      await check(page, testInfo, name);
    }
  });

  test('editor, live preview and preview page', async ({ page }, testInfo) => {
    await signIn(page, testInfo);
    await spaGoto(page, '/patterns');
    const edit = page.locator('a[href$="/edit"]').first();
    await expect(edit).toBeVisible({ timeout: 15_000 });
    const href = await edit.getAttribute('href');
    expect(href).toBeTruthy();
    await spaGoto(page, href ?? '/patterns');
    await page.waitForSelector('.ProseMirror', { timeout: 15_000 });
    await check(page, testInfo, '04-editor');

    await spaGoto(page, (href ?? '').replace('/edit', '/preview'));
    await page.waitForSelector('.ag-article', { timeout: 15_000 });
    await check(page, testInfo, '05-preview');
  });

  test('the dashboard never exposes private reader content', async ({ page }, testInfo) => {
    await signIn(page, testInfo);
    await spaGoto(page, '/users');
    await page.waitForTimeout(600);
    // the reader table shows account facts only
    const table = (await page.locator('table').first().innerText()).toLowerCase();
    for (const forbidden of [
      'highlight',
      'note',
      'progress',
      'favourite',
      'تظليل',
      'ملاحظ',
      'مفضل',
    ]) {
      expect(table, `reader table must not contain "${forbidden}"`).not.toContain(forbidden);
    }
    // and the page tells the operator why
    await expect(page.locator('main')).toContainText(/private|خاص/i);
  });
});
