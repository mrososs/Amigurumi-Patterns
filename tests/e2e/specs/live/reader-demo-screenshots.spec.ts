import { mkdirSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { API_ORIGIN, currentTarget, deleteReader, loginReader, newReader } from '../../helpers/api';
import { exact, label } from '../../helpers/i18n';
import { createNotebookNoteViaApi } from '../../helpers/notebook';
import { localeOf, seedPreferences, settle, spaGoto, type Locale } from '../../helpers/page';
import { scrollReader, selectInParagraph, tap } from '../../helpers/reader';

/**
 * Populated client-demo screenshots of the MOBILE app with the REAL imported content (staging), in one language per
 * project. Written to client-demo/screenshots/mobile-<locale>/ (git-ignored: they show client photographs).
 *
 *   E2E_TARGET=staging pnpm exec playwright test -c playwright.live.config.ts specs/live/reader-demo-screenshots.spec.ts
 *
 * It also checks the content the way a client would see it: no broken image in any captured view.
 * Creates one throwaway reader and deletes it at the end.
 */
test.describe.configure({ mode: 'serial' });

interface PatternRow {
  id: string;
  title: string;
  categoryId: string;
}
interface DetailImage {
  type?: string;
  content?: DetailImage[];
}

async function api<T>(path: string, token?: string): Promise<T> {
  const res = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1${path}`, {
    headers: {
      Accept: 'application/json',
      'X-Amigurumi-Client': 'mobile',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!res.ok) throw new Error(`${path} -> ${String(res.status)}`);
  return (await res.json()) as T;
}

function countImages(node: DetailImage): number {
  return (
    (node.type === 'image' ? 1 : 0) + (node.content ?? []).reduce((n, c) => n + countImages(c), 0)
  );
}

/** The pattern with the most inline photographs among the first published ones: the best showcase. */
async function richestPattern(locale: Locale): Promise<PatternRow> {
  const list = await api<{ items: PatternRow[] }>(`/patterns?locale=${locale}&pageSize=20`);
  let best: { row: PatternRow; images: number } | null = null;
  for (const row of list.items.slice(0, 12)) {
    const detail = await api<{ article: { content: DetailImage } }>(`/patterns/${row.id}`);
    const images = countImages(detail.article.content);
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
            return (
              r.bottom > 0 &&
              r.top < innerHeight &&
              r.right > 0 &&
              r.left < innerWidth &&
              r.width > 8 &&
              r.height > 8
            );
          };
          const imgs = [...document.querySelectorAll('img')].filter(inView);
          const broken = imgs.filter((i) => !i.complete || i.naturalWidth === 0);
          return { total: imgs.length, broken: broken.map((i) => i.currentSrc || i.src) };
        }),
      { timeout: 30_000, message: `every visible image on ${where} loads` },
    )
    .toMatchObject({ broken: [] });
}

test('demo screenshots: the populated mobile app with real content', async ({ page }, testInfo) => {
  const locale = localeOf(testInfo);
  const dir = `../../client-demo/screenshots/mobile-${locale}`;
  mkdirSync(dir, { recursive: true });
  let n = 0;
  const capture = async (name: string, fullPage = false): Promise<void> => {
    n += 1;
    await page.waitForTimeout(500);
    await page.screenshot({
      path: `${dir}/${String(n).padStart(2, '0')}-${name}.png`,
      fullPage,
      animations: 'allow',
    });
  };

  const pattern = await richestPattern(locale);
  const categories = await api<{ items: { id: string; patternCount: number }[] }>('/categories');
  const category = categories.items.find((c) => c.id === pattern.categoryId) ?? categories.items[0];
  const reader = newReader(`demo-${locale}`);
  let token: string | null = null;

  try {
    // ── first run (before preferences are seeded): splash and onboarding ─────────────────────────
    await page.goto('/onboarding/1');
    await settle(page);
    await capture('onboarding-1');

    // ── guest: discovery ─────────────────────────────────────────────────────────────────────────
    await seedPreferences(page, locale);
    await page.goto('/tabs/home');
    await settle(page);
    await expect(page.locator('a[href^="/pattern/"]').first()).toBeVisible({ timeout: 30_000 });
    await visibleImagesLoaded(page, 'home');
    await capture('home');
    await page.mouse.wheel(0, 700);
    await page.waitForTimeout(800);
    await visibleImagesLoaded(page, 'home (scrolled)');
    await capture('home-scrolled');

    await spaGoto(page, '/tabs/explore');
    await settle(page);
    await visibleImagesLoaded(page, 'explore');
    await capture('explore');

    if (category) {
      await spaGoto(page, `/category/${category.id}`);
      await settle(page);
      await expect(page.locator('img:visible').nth(1)).toBeVisible({ timeout: 30_000 });
      await visibleImagesLoaded(page, 'category');
      await capture('category');
    }

    const word = pattern.title.split(/\s+/).find((w) => w.length >= 4) ?? pattern.title;
    await spaGoto(page, `/search?q=${encodeURIComponent(word)}`);
    await settle(page);
    await expect(page.locator('img:visible').first()).toBeVisible({ timeout: 30_000 });
    await visibleImagesLoaded(page, 'search');
    await capture('search');

    // ── guest: reading ───────────────────────────────────────────────────────────────────────────
    await spaGoto(page, `/pattern/${pattern.id}`);
    await page.waitForSelector('.ag-article', { timeout: 30_000 });
    await visibleImagesLoaded(page, 'article top');
    await capture('article-top');
    for (const [fraction, name] of [
      [0.12, 'article-materials'],
      [0.35, 'article-steps'],
      [0.6, 'article-photos'],
      [0.97, 'article-end'],
    ] as const) {
      await scrollReader(page, fraction);
      await page.waitForTimeout(900);
      await visibleImagesLoaded(page, name);
      await capture(name);
    }
    await scrollReader(page, 0);
    await tap(
      page,
      page.getByRole('button', { name: exact(label(locale, 'reader.topbar.contents')) }),
    );
    await page.waitForTimeout(900);
    await capture('contents-sheet');
    await tap(page, page.getByRole('button', { name: exact(label(locale, 'actions.close')) }));
    await page.waitForTimeout(900);
    await expect(page.locator('ion-modal.show-modal')).toHaveCount(0, { timeout: 10_000 });
    await tap(
      page,
      page.getByRole('button', { name: exact(label(locale, 'reader.topbar.appearance')) }),
    );
    await page.waitForTimeout(900);
    await tap(page, page.getByRole('radio', { name: new RegExp(label(locale, 'theme.sepia')) }));
    await page.waitForTimeout(700);
    await capture('appearance-sepia');
    await tap(page, page.getByRole('button', { name: exact(label(locale, 'actions.close')) }));
    await page.waitForTimeout(900);

    // ── a signed-in reader: library, annotations, notebook, profile ──────────────────────────────
    await page.goto('/auth/register');
    await page.locator('input[autocomplete="name"]').fill(reader.displayName);
    await page.locator('input[type="email"]').fill(reader.email);
    await page.locator('input[type="password"]').fill(reader.password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: exact(label(locale, 'auth.register.submit')) }).click();
    await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
    token = (await loginReader(reader)).tokens.accessToken;

    await spaGoto(page, `/pattern/${pattern.id}`);
    await page.waitForSelector('.ag-article', { timeout: 30_000 });
    await page.getByRole('button', { name: exact(label(locale, 'reader.topbar.save')) }).click();
    await expect(
      page.getByRole('button', { name: exact(label(locale, 'reader.topbar.saved')) }),
    ).toBeVisible();
    const toolbar = page.getByRole('toolbar');
    await scrollReader(page, 0.2);
    await selectInParagraph(page, 2, 18);
    await expect(toolbar).toBeVisible();
    await tap(
      page,
      toolbar.getByRole('button', { name: exact(label(locale, 'reader.selection.highlight')) }),
    );
    await expect(toolbar).toBeHidden();
    await selectInParagraph(page, 4, 18);
    await expect(toolbar).toBeVisible();
    await tap(
      page,
      toolbar.getByRole('button', { name: exact(label(locale, 'reader.selection.addNote')) }),
    );
    await page
      .locator('textarea')
      .first()
      .fill(locale === 'ar' ? 'أستخدم خيطاً أنعم لهذا الجزء' : 'Use a softer yarn for this part');
    await page.getByRole('button', { name: exact(label(locale, 'reader.note.save')) }).click();
    await expect(page.locator('.ag-article mark.ag-annotation')).toHaveCount(2);
    await capture('article-highlight-and-note');
    await scrollReader(page, 0.5);
    await page.waitForTimeout(4_000); // reading progress is saved after a pause

    await spaGoto(page, '/tabs/library');
    await settle(page);
    await visibleImagesLoaded(page, 'library saved');
    await capture('library-saved');
    await page.getByRole('tab', { name: exact(label(locale, 'library.tabs.reading')) }).click();
    await page.waitForTimeout(900);
    await capture('library-reading');
    await spaGoto(page, '/library/notes');
    await settle(page);
    await capture('pattern-notes');

    const t = (ar: string, en: string) => (locale === 'ar' ? ar : en);
    await createNotebookNoteViaApi(token, {
      type: 'delivery',
      category: 'deliveries',
      title: t('تسليم فيل لمنى', 'Elephant for Mona'),
      customerName: t('منى', 'Mona'),
      dueDate: '2026-12-20',
      pinned: true,
    });
    await createNotebookNoteViaApi(token, {
      type: 'shopping',
      category: 'shopping',
      title: t('شراء مستلزمات الكروشيه', 'Crochet supplies'),
      items: [
        {
          id: '0197a1f0-7000-7000-8000-000000000001',
          text: t('خيط قطيفة أبيض', 'White velvet yarn'),
          done: false,
          quantity: '2',
        },
        {
          id: '0197a1f0-7000-7000-8000-000000000002',
          text: t('عيون أمان', 'Safety eyes'),
          done: true,
          quantity: '24 mm',
        },
        {
          id: '0197a1f0-7000-7000-8000-000000000003',
          text: t('حشو', 'Stuffing'),
          done: false,
          quantity: null,
        },
      ],
    });
    await createNotebookNoteViaApi(token, {
      type: 'note',
      category: 'ideas',
      title: t('فكرة: مجموعة حيوانات الغابة', 'Idea: forest animals set'),
      body: t('دب، ثعلب، أرنب. ألوان ترابية.', 'Bear, fox, rabbit. Earthy colours.'),
    });
    await spaGoto(page, '/tabs/notes');
    await settle(page);
    await expect(page.getByText(t('تسليم فيل لمنى', 'Elephant for Mona')).first()).toBeVisible({
      timeout: 20_000,
    });
    await capture('notebook');
    await spaGoto(page, '/notebook/new');
    await settle(page);
    await capture('notebook-editor');

    await spaGoto(page, '/tabs/profile');
    await settle(page);
    await capture('profile');
    await spaGoto(page, '/settings');
    await settle(page);
    await capture('settings');
  } finally {
    if (token) await deleteReader(token).catch(() => undefined);
  }
});
