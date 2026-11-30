import { expect, type Page, type TestInfo } from '@playwright/test';

export type Locale = 'ar' | 'en';

export function localeOf(testInfo: TestInfo): Locale {
  const value = testInfo.project.metadata.locale as unknown;
  return value === 'en' ? 'en' : 'ar';
}

/**
 * Seeds the device-level preferences (language, onboarding seen) before the app boots, exactly as the app
 * stores them. Only non-sensitive UI preferences are written; no tokens.
 */
export async function seedPreferences(
  page: Page,
  locale: Locale,
  options: { onboardingSeen?: boolean; theme?: 'light' | 'dark' | 'sepia' | 'system' } = {},
): Promise<void> {
  await page.addInitScript(
    ({ locale: lang, onboardingSeen, theme }) => {
      localStorage.setItem(
        'amg:preferences.v1',
        JSON.stringify({
          locale: lang,
          onboardingSeen,
          reading: { theme, fontSize: 19, lineSpacing: 'normal' },
        }),
      );
      localStorage.setItem('amg-admin:locale', lang);
    },
    { locale, onboardingSeen: options.onboardingSeen ?? true, theme: options.theme ?? 'light' },
  );
}

/** The page must never scroll sideways: the most common mobile layout bug and a direct design requirement. */
export async function expectNoHorizontalOverflow(page: Page, label = 'page'): Promise<void> {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const offenders: string[] = [];
    for (const el of Array.from(document.querySelectorAll<HTMLElement>('body *'))) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && (rect.right > window.innerWidth + 1 || rect.left < -1)) {
        const style = getComputedStyle(el);
        // elements inside their own scroll container (carousels, tables) are allowed to extend
        let scrollParent = el.parentElement;
        let contained = false;
        while (scrollParent) {
          const s = getComputedStyle(scrollParent);
          if (/(auto|scroll|hidden|clip)/.test(s.overflowX)) {
            contained = true;
            break;
          }
          scrollParent = scrollParent.parentElement;
        }
        if (!contained && style.position !== 'fixed' && offenders.length < 5) {
          offenders.push(
            `${el.tagName.toLowerCase()}.${(el.getAttribute('class') ?? '').slice(0, 40)}`,
          );
        }
      }
    }
    return { scroll: doc.scrollWidth - window.innerWidth, offenders };
  });
  expect(overflow.scroll, `${label}: document scrolls horizontally`).toBeLessThanOrEqual(1);
  expect(overflow.offenders, `${label}: elements overflow the viewport`).toEqual([]);
}

export async function expectDirection(page: Page, locale: Locale): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('dir', locale === 'ar' ? 'rtl' : 'ltr');
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

/** Waits for web fonts so screenshots do not differ by font fallback timing. */
export async function settle(page: Page): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState('networkidle');
}

/**
 * In-app navigation that keeps the in-memory session (a full page load would sign out in mock mode).
 * Works with vue-router's history listener.
 */
export async function spaGoto(page: Page, path: string): Promise<void> {
  await page.evaluate((target) => {
    window.history.pushState({}, '', target);
    window.dispatchEvent(new PopStateEvent('popstate', { state: {} }));
  }, path);
  await page.waitForURL(
    (url) => url.pathname + url.search === path || url.pathname === path.split('?')[0],
  );
  await settle(page);
}

/** Saves a screenshot to tests/e2e/screenshots/<project>/<name>.png for visual inspection. */
export async function shot(
  page: Page,
  testInfo: TestInfo,
  name: string,
  fullPage = false,
): Promise<void> {
  await page.screenshot({
    path: `screenshots/${testInfo.project.name}/${name}.png`,
    fullPage,
    animations: 'disabled',
  });
}
