import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { API_ORIGIN, currentTarget } from '../../helpers/api';
import { ownerCredentials } from '../../helpers/admin';
import { loginUi } from '../../helpers/adminUi';
import { localeOf, settle } from '../../helpers/page';

/**
 * Populated client-demo screenshots of the ADMIN DASHBOARD with the REAL imported content, one run per language.
 * Written to client-demo/screenshots/dashboard/ (git-ignored: they show client photographs).
 *
 *   E2E_TARGET=staging pnpm exec playwright test -c playwright.live.config.ts --project=live-admin-en specs/live/admin-demo-screenshots.spec.ts
 *
 * Signs in once through the real login page (staging: the temporary test owner; login is limited to 5 per 15 minutes).
 * Read-only: nothing is created, changed or deleted.
 */
test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

interface PatternRow {
  id: string;
  title: string;
}
interface Node {
  type?: string;
  content?: Node[];
}

async function publicJson<T>(path: string): Promise<T> {
  const res = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1${path}`, {
    headers: { Accept: 'application/json', 'X-Amigurumi-Client': 'mobile' },
  });
  if (!res.ok) throw new Error(`${path} -> ${String(res.status)}`);
  return (await res.json()) as T;
}

const imagesIn = (n: Node): number =>
  (n.type === 'image' ? 1 : 0) + (n.content ?? []).reduce((sum, c) => sum + imagesIn(c), 0);

async function richestPattern(locale: 'ar' | 'en'): Promise<PatternRow> {
  const list = await publicJson<{ items: PatternRow[] }>(`/patterns?locale=${locale}&pageSize=20`);
  let best: { row: PatternRow; images: number } | null = null;
  for (const row of list.items.slice(0, 12)) {
    const detail = await publicJson<{ article: { content: Node } }>(`/patterns/${row.id}`);
    const images = imagesIn(detail.article.content);
    if (!best || images > best.images) best = { row, images };
  }
  if (!best) throw new Error(`no published ${locale} pattern`);
  return best.row;
}

async function visibleImagesLoaded(page: Page, where: string): Promise<void> {
  await expect
    .poll(
      () =>
        page.evaluate(() => {
          const inView = (el: Element) => {
            const r = el.getBoundingClientRect();
            return r.bottom > 0 && r.top < innerHeight && r.width > 8 && r.height > 8;
          };
          const broken = [...document.querySelectorAll('img')]
            .filter(inView)
            .filter((i) => !i.complete || i.naturalWidth === 0);
          return { broken: broken.map((i) => i.currentSrc || i.src) };
        }),
      { timeout: 30_000, message: `every visible image on ${where} loads` },
    )
    .toMatchObject({ broken: [] });
}

test('demo screenshots: the populated dashboard with real content', async ({ page }, testInfo) => {
  const locale = localeOf(testInfo);
  const dir = '../../client-demo/screenshots/dashboard';
  mkdirSync(dir, { recursive: true });
  let n = 0;
  const capture = async (name: string): Promise<void> => {
    n += 1;
    await page.waitForTimeout(600);
    await page.screenshot({
      path: `${dir}/${locale}-${String(n).padStart(2, '0')}-${name}.png`,
      animations: 'allow',
    });
  };
  const go = async (path: string): Promise<void> => {
    await page.goto(path);
    await settle(page);
  };

  const pattern = await richestPattern(locale);
  // the dashboard keeps its language in local storage and ignores the browser language: set it for this run
  await page.addInitScript((value) => {
    try {
      localStorage.setItem('amg-admin:locale', value);
    } catch {
      // storage unavailable: the dashboard stays in its default language
    }
  }, locale);

  await page.goto('/login');
  await settle(page);
  await capture('login');
  await loginUi(page, ownerCredentials());

  await go('/overview');
  await expect(page.locator('main, [role="main"]').first()).toBeVisible();
  await capture('overview');

  await go('/patterns');
  // 35 patterns, newest first, over several pages: search for the showcase pattern so it is on screen
  await page
    .getByRole('searchbox')
    .or(page.locator('input[type="search"]'))
    .first()
    .fill(pattern.title.slice(0, 12));
  await expect(page.getByText(pattern.title.slice(0, 12)).first()).toBeVisible({ timeout: 30_000 });
  // the screenshot shows the real catalogue: search cleared, "Published" tab (archived test patterns stay out of it)
  await page.getByRole('searchbox').first().fill('');
  await page
    .locator('.adm-tab')
    .filter({ hasText: /^(Published|منشور)/u })
    .click();
  await settle(page);
  await visibleImagesLoaded(page, 'patterns list');
  await capture('patterns');

  await go(`/patterns/${pattern.id}/edit`);
  await page.waitForSelector('.ProseMirror', { timeout: 30_000 });
  await visibleImagesLoaded(page, 'editor');
  await capture('editor');
  await page.mouse.wheel(0, 900);
  await page.waitForTimeout(800);
  await visibleImagesLoaded(page, 'editor (scrolled)');
  await capture('editor-article');

  await go(`/patterns/${pattern.id}/preview`);
  await page.waitForSelector('.ag-article', { timeout: 30_000 });
  await visibleImagesLoaded(page, 'preview');
  await capture('preview');

  await go('/categories');
  await capture('categories');

  await go('/media');
  await expect(page.locator('img').first()).toBeVisible({ timeout: 30_000 });
  await visibleImagesLoaded(page, 'media library');
  await capture('media');

  await go('/users');
  await capture('readers');
  await go('/notifications');
  await capture('notifications');
  await go('/analytics');
  await capture('analytics');
  await go('/advertising');
  await capture('advertising');
  await go('/settings');
  await capture('settings');
});
