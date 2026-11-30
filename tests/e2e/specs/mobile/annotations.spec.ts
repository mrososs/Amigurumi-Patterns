import { expect, test } from '@playwright/test';
import {
  expectNoHorizontalOverflow,
  localeOf,
  seedPreferences,
  settle,
  shot,
  spaGoto,
} from '../../helpers/page';

const READER = { email: 'demo@amigurumi.test', password: 'demo-password-1' };

test.describe('mobile: reading and annotating @visual', () => {
  test('select text, highlight it, and see it drawn in the article', async ({ page }, testInfo) => {
    await seedPreferences(page, localeOf(testInfo));
    await page.goto('/auth/login');
    await page.locator('input[type="email"]').fill(READER.email);
    await page.locator('input[type="password"]').fill(READER.password);
    await page.locator('input[type="password"]').press('Enter');
    await page.waitForURL(/\/tabs\/home/, { timeout: 15_000 });

    // open a pattern from the home feed, like a real reader would
    await spaGoto(page, '/tabs/home');
    const card = page.locator('[href^="/pattern/"]').first();
    await expect(card).toBeVisible({ timeout: 15_000 });
    await card.click();
    await page.waitForSelector('.ag-article', { timeout: 15_000 });

    // the article is one continuous scroll: no step cards, no counters
    await expect(page.locator('[class*="counter"], [class*="step-card"]')).toHaveCount(0);

    const before = await page.locator('.ag-article mark.ag-annotation').count();

    // a REAL DOM selection inside one paragraph, as a long-press would make
    const selected = await page.evaluate(() => {
      const candidates = Array.from(document.querySelectorAll<HTMLElement>('.ag-article .ag-p'));
      const target = candidates.find(
        (p) => p.textContent.length > 40 && !p.querySelector('mark.ag-annotation'),
      );
      const text = target?.firstChild;
      if (!target || !text) return false;
      target.scrollIntoView({ block: 'center' });
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, Math.min(18, (text.textContent ?? '').length));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return true;
    });
    expect(selected).toBe(true);

    const toolbar = page.getByRole('toolbar');
    await expect(toolbar).toBeVisible({ timeout: 5_000 });
    await expectNoHorizontalOverflow(page, 'selection toolbar');
    await shot(page, testInfo, '17-select-and-highlight');

    // first action is Highlight
    await toolbar.locator('button').first().click();
    await expect(page.locator('.ag-article mark.ag-annotation')).toHaveCount(before + 1, {
      timeout: 5_000,
    });
    await settle(page);
    await shot(page, testInfo, '17b-highlight-drawn');
  });
});
