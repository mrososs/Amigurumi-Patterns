import { expect, test, type Page, type TestInfo } from '@playwright/test';
import {
  expectNoHorizontalOverflow,
  localeOf,
  seedPreferences,
  settle,
  spaGoto,
  type Locale,
} from '../../helpers/page';

/**
 * Regression tests for the ANDROID layout problems found on a real phone: the status bar covering headers, a bottom
 * navigation far taller than designed, and content hidden behind it.
 *
 * A browser has no system bars, so this test SIMULATES them exactly as Android reports them to a page: the design tokens
 * `--ag-safe-top` / `--ag-safe-bottom` are set to what `env(safe-area-inset-*)` returns on a punch-hole phone with the
 * three-button bar (top 32px, bottom 48px) and with gesture navigation (top 32px, bottom 20px). It proves the CSS
 * applies each inset once. It does NOT prove what a real Android WebView reports (that needs a device).
 */
const WIDTHS = [320, 360, 375, 390, 412] as const;
const TABS = [
  '/tabs/home',
  '/tabs/explore',
  '/tabs/library',
  '/tabs/notes',
  '/tabs/profile',
] as const;
const NAV_CONTENT = 64; // --ag-bottom-nav
const INSETS = {
  'three-button bar': { top: 32, bottom: 48 },
  'gesture navigation': { top: 32, bottom: 20 },
} as const;

const READER = { email: 'demo@amigurumi.test', password: 'demo-password-1' };

async function signIn(page: Page): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[type="email"]').fill(READER.email);
  await page.locator('input[type="password"]').fill(READER.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
}

async function simulateInsets(page: Page, top: number, bottom: number): Promise<void> {
  await page.evaluate(
    ({ top: t, bottom: b }) => {
      const style = document.documentElement.style;
      style.setProperty('--ag-safe-top', `${String(t)}px`);
      style.setProperty('--ag-safe-bottom', `${String(b)}px`);
      style.setProperty('--ag-safe-left', '0px');
      style.setProperty('--ag-safe-right', '0px');
    },
    { top, bottom },
  );
}

interface Measures {
  outletTop: number;
  barHeight: number;
  barBottomGap: number;
  viewportHeight: number;
  underStatusBar: string | null;
  contentBottomVsBarTop: number;
  lastChildBottomVsContentBottom: number;
  labelsClipped: number;
}

/** Everything the assertions need, measured in the page. */
async function measure(page: Page): Promise<Measures> {
  return page.evaluate(() => {
    const outlet = document.querySelector('ion-app > ion-router-outlet');
    const bar = document.querySelector('ion-tab-bar');
    const visible = (el: Element) => !el.closest('.ion-page-hidden');
    const content = [...document.querySelectorAll('ion-tabs ion-content')].find(visible) ?? null;
    const outletTop = outlet?.getBoundingClientRect().top ?? -1;
    const barRect = bar?.getBoundingClientRect();
    const scroller = content?.shadowRoot?.querySelector('.inner-scroll') ?? null;
    if (scroller) scroller.scrollTop = scroller.scrollHeight;
    const contentRect = content?.getBoundingClientRect();
    const lastChild = content
      ? [...content.children].filter((c) => c.getBoundingClientRect().height > 0).pop()
      : null;
    // what is painted in the middle of the status bar area: must never be page content
    const probe = document.elementFromPoint(window.innerWidth / 2, outletTop / 2);
    const labels = [...document.querySelectorAll('.mb-tab__label')];
    return {
      outletTop,
      barHeight: barRect?.height ?? -1,
      barBottomGap: barRect ? window.innerHeight - barRect.bottom : -1,
      viewportHeight: window.innerHeight,
      underStatusBar: probe?.closest('ion-page, ion-content, ion-router-outlet')
        ? probe.tagName.toLowerCase()
        : null,
      contentBottomVsBarTop: contentRect && barRect ? contentRect.bottom - barRect.top : 0,
      lastChildBottomVsContentBottom:
        lastChild && contentRect
          ? lastChild.getBoundingClientRect().bottom - contentRect.bottom
          : 0,
      labelsClipped: labels.filter((l) => l.scrollHeight > l.clientHeight + 1).length,
    };
  });
}

async function checkTab(
  page: Page,
  route: string,
  insets: { top: number; bottom: number },
  where: string,
) {
  await spaGoto(page, route);
  await settle(page);
  await page.waitForTimeout(400);
  await expectNoHorizontalOverflow(page, where);
  const m = await measure(page);
  // top: every page starts below the status bar and nothing is painted inside that area
  expect(m.outletTop, `${where}: pages start below the status bar`).toBeCloseTo(insets.top, 0);
  expect(m.underStatusBar, `${where}: no page content under the status bar`).toBeNull();
  // bottom: compact bar = content area + ONE inset, flush with the screen edge
  expect(m.barHeight, `${where}: tab bar height is ${String(NAV_CONTENT)} + the inset`).toBeCloseTo(
    NAV_CONTENT + insets.bottom,
    0,
  );
  expect(m.barBottomGap, `${where}: tab bar reaches the screen edge`).toBeCloseTo(0, 0);
  // the page ends where the bar starts, and its last item is not clipped by it
  expect(
    Math.abs(m.contentBottomVsBarTop),
    `${where}: content ends at the tab bar`,
  ).toBeLessThanOrEqual(1.5);
  expect(
    m.lastChildBottomVsContentBottom,
    `${where}: last item reachable above the bar`,
  ).toBeLessThanOrEqual(1.5);
  expect(m.labelsClipped, `${where}: no tab label is clipped`).toBe(0);
}

/** Sizes are set inside the tests, so one project per language is enough. */
function onlyOncePerLanguage(testInfo: TestInfo): void {
  testInfo.skip(testInfo.project.metadata.viewport !== '390x844', 'one project per language');
}

test.describe('android layout: system bars and bottom navigation @native-layout', () => {
  test.setTimeout(300_000);

  test('every tab at five widths, with a three-button bar and with gesture navigation', async ({
    page,
  }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: true, theme: 'light' });
    await page.setViewportSize({ width: 390, height: 844 });
    await signIn(page);
    for (const [mode, insets] of Object.entries(INSETS)) {
      for (const width of WIDTHS) {
        await page.setViewportSize({ width, height: 800 });
        await simulateInsets(page, insets.top, insets.bottom);
        for (const route of TABS) {
          await checkTab(page, route, insets, `${locale} ${mode} ${String(width)}px ${route}`);
        }
      }
    }
  });

  test('light, dark and sepia themes keep the same geometry', async ({ page }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    for (const theme of ['dark', 'sepia'] as const) {
      await seedPreferences(page, locale, { onboardingSeen: true, theme });
      await page.setViewportSize({ width: 360, height: 800 });
      await signIn(page);
      await simulateInsets(page, 32, 48);
      for (const route of TABS) {
        await checkTab(
          page,
          route,
          INSETS['three-button bar'],
          `${locale} ${theme} 360px ${route}`,
        );
      }
      expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe(theme);
    }
  });

  test('screens outside the tabs start below the status bar and keep the bottom inset for their own content', async ({
    page,
  }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: true, theme: 'light' });
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    await simulateInsets(page, 32, 48);

    for (const route of ['/settings', '/profile/edit', '/search?q=a']) {
      await spaGoto(page, route);
      await settle(page);
      await page.waitForTimeout(300);
      await expectNoHorizontalOverflow(page, `${locale} ${route}`);
      const m = await page.evaluate(() => {
        const outlet = document.querySelector('ion-app > ion-router-outlet');
        const probe = document.elementFromPoint(window.innerWidth / 2, 12);
        return {
          top: outlet?.getBoundingClientRect().top ?? -1,
          under: Boolean(probe?.closest('ion-page, ion-content, ion-router-outlet')),
          // a page outside the tabs sees the REAL bottom inset (nothing consumed it)
          bottomVar: getComputedStyle(
            document.querySelector('ion-content:not(ion-tabs ion-content)') ?? document.body,
          )
            .getPropertyValue('--ag-safe-bottom')
            .trim(),
        };
      });
      expect(m.top, `${route}: below the status bar`).toBeCloseTo(32, 0);
      expect(m.under, `${route}: nothing painted under the status bar`).toBe(false);
      expect(m.bottomVar, `${route}: keeps the real bottom inset`).toBe('48px');
    }
  });

  test('screens outside the tabs close the system navigation zone; tab pages leave it to the tab bar', async ({
    page,
  }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: true, theme: 'light' });
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    await simulateInsets(page, 32, 48);
    const strip = (): Promise<{ height: string; position: string; color: string; bg: string }> =>
      page.evaluate(() => {
        const visible = [
          ...document.querySelectorAll('ion-app > ion-router-outlet > .ion-page'),
        ].find((el) => !el.classList.contains('ion-page-hidden'));
        const after = visible ? getComputedStyle(visible, '::after') : null;
        return {
          height: after?.blockSize ?? 'none',
          position: after?.position ?? 'none',
          color: after?.backgroundColor ?? '',
          bg: getComputedStyle(document.documentElement).getPropertyValue('--ag-bg').trim(),
        };
      });
    for (const route of ['/settings', '/profile/edit', '/notifications']) {
      await spaGoto(page, route);
      await settle(page);
      await page.waitForTimeout(300);
      const s = await strip();
      expect(s.height, `${locale} ${route}: strip as high as the inset`).toBe('48px');
      expect(s.position, `${locale} ${route}: strip is positioned at the page bottom`).toBe(
        'absolute',
      );
      expect(s.color, `${locale} ${route}: strip is opaque`).not.toBe('rgba(0, 0, 0, 0)');
    }
    // inside the tabs the tab bar owns that zone: no strip
    await spaGoto(page, '/tabs/home');
    await settle(page);
    await page.waitForTimeout(300);
    expect((await strip()).height, `${locale} /tabs/home: no strip over the tab bar`).toBe('auto');
  });

  /** Scrolls the visible page to its end and returns how far its last element reaches below the usable screen area. */
  async function lastItemOverlap(page: Page, bottomInset: number): Promise<number> {
    return page.evaluate((inset) => {
      const content = [...document.querySelectorAll('ion-content')].find(
        (c) => !c.closest('.ion-page-hidden'),
      );
      if (!content) return 9999;
      const scroller = content.shadowRoot?.querySelector('.inner-scroll');
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      const last = [...content.children].filter((c) => c.getBoundingClientRect().height > 0).pop();
      return last ? last.getBoundingClientRect().bottom - (window.innerHeight - inset) : 0;
    }, bottomInset);
  }

  test('screens outside the tabs end above the bottom bar (signed in and the sign-in screens)', async ({
    page,
  }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: true, theme: 'light' });
    // sign-in screens, signed out
    await page.setViewportSize({ width: 360, height: 640 });
    for (const route of ['/auth/login', '/auth/register', '/auth/forgot']) {
      await page.goto(route);
      await simulateInsets(page, 32, 48);
      await settle(page);
      await page.waitForTimeout(300);
      expect(
        await lastItemOverlap(page, 48),
        `${locale} ${route}: last element clears the bottom bar`,
      ).toBeLessThanOrEqual(1.5);
    }
    // signed in, outside the tabs
    await signIn(page);
    await simulateInsets(page, 32, 48);
    for (const route of [
      '/settings',
      '/profile/edit',
      '/notifications',
      '/search?q=a',
      '/library/notes',
      '/reminders',
    ]) {
      await spaGoto(page, route);
      await settle(page);
      await page.waitForTimeout(300);
      expect(
        await lastItemOverlap(page, 48),
        `${locale} ${route}: last element clears the bottom bar`,
      ).toBeLessThanOrEqual(1.5);
    }
  });

  test('tab pages do not add the bottom inset a second time', async ({ page }, testInfo) => {
    onlyOncePerLanguage(testInfo);
    const locale: Locale = localeOf(testInfo);
    await seedPreferences(page, locale, { onboardingSeen: true, theme: 'light' });
    await page.setViewportSize({ width: 360, height: 800 });
    await signIn(page);
    await simulateInsets(page, 32, 48);
    await spaGoto(page, '/tabs/home');
    await settle(page);
    const inside = await page.evaluate(() => {
      const el = document.querySelector(
        'ion-tabs ion-router-outlet .ion-page:not(.ion-page-hidden) ion-content',
      );
      return el ? getComputedStyle(el).getPropertyValue('--ag-safe-bottom').trim() : 'missing';
    });
    expect(inside).toBe('0px');
  });
});
