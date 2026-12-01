import { expect, test, type Page } from '@playwright/test';
import {
  currentTarget,
  deleteReader,
  loginReader,
  myFavorites,
  myHighlights,
  myNotes,
  myProgress,
  newReader,
  publishedPatterns,
  rawNoteStatus,
  registerReader,
  type TestReader,
} from '../../helpers/api';
import { exact, label } from '../../helpers/i18n';
import {
  expectDirection,
  expectNoHorizontalOverflow,
  localeOf,
  seedPreferences,
  settle,
  shot,
  spaGoto,
} from '../../helpers/page';
import { readerScrollRatio, scrollReader, selectInParagraph, tap } from '../../helpers/reader';

/**
 * Reader journey against the REAL API (local Worker or staging; see playwright.live.config.ts).
 * Real D1 rows are created and deleted. Tokens live in memory only, so a page reload really signs the reader out and
 * the second half of the test proves that everything personal comes back from the server.
 */
test.describe.configure({ mode: 'serial' });

test('reader: register, read, save, highlight, note, progress, reload, persistence, privacy', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const reader: TestReader = newReader(`reader-${locale}`);
  const stranger: TestReader = newReader(`stranger-${locale}`);
  const tokens: string[] = [];

  try {
    // ── 1. discover (guest) ─────────────────────────────────────────────────
    const catalogue = await publishedPatterns(locale);
    expect(
      catalogue.length,
      `a published ${locale} pattern exists on ${currentTarget()}`,
    ).toBeGreaterThan(0);
    const pattern = catalogue[0];
    if (!pattern) throw new Error('no pattern');

    await seedPreferences(page, locale);
    await page.goto('/tabs/home');
    await settle(page);
    await expectDirection(page, locale);
    await expect(page.locator(`[href="/pattern/${pattern.id}"]`).first()).toBeVisible({
      timeout: 30_000,
    });
    await expectNoHorizontalOverflow(page, 'home (live)');
    await shot(page, testInfo, 'live-01-home');

    // ── 2. register through the UI ──────────────────────────────────────────
    await page.goto('/auth/register');
    await page.locator('input[autocomplete="name"]').fill(reader.displayName);
    await page.locator('input[type="email"]').fill(reader.email);
    await page.locator('input[type="password"]').fill(reader.password);
    await page.getByRole('checkbox').check();
    await page.getByRole('button', { name: exact(label(locale, 'auth.register.submit')) }).click();
    await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
    await shot(page, testInfo, 'live-02-registered');

    // ── 3. open the real article ────────────────────────────────────────────
    await spaGoto(page, `/pattern/${pattern.id}`);
    await page.waitForSelector('.ag-article', { timeout: 30_000 });
    await expect(page.locator('.ag-article .ag-heading').first()).toBeVisible();
    expect(await page.locator('.ag-article .ag-p').count()).toBeGreaterThan(2);
    await expectNoHorizontalOverflow(page, 'reader (live)');
    await shot(page, testInfo, 'live-03-reader-start');

    // ── 4. save the pattern ─────────────────────────────────────────────────
    await page.getByRole('button', { name: exact(label(locale, 'reader.topbar.save')) }).click();
    await expect(
      page.getByRole('button', { name: exact(label(locale, 'reader.topbar.saved')) }),
    ).toBeVisible();

    // ── 5. highlight ────────────────────────────────────────────────────────
    const marksBefore = await page.locator('.ag-article mark.ag-annotation').count();
    await selectInParagraph(page, 0);
    const toolbar = page.getByRole('toolbar');
    await expect(toolbar).toBeVisible();
    await tap(
      page,
      toolbar.getByRole('button', { name: exact(label(locale, 'reader.selection.highlight')) }),
    );
    await expect(page.locator('.ag-article mark.ag-annotation')).toHaveCount(marksBefore + 1);
    // the app closes the toolbar and clears the selection after saving; a person waits for that before selecting again
    await expect(toolbar).toBeHidden();

    // ── 6. sticky note ──────────────────────────────────────────────────────
    const noteText = `e2e note ${Date.now().toString(36)}`;
    await selectInParagraph(page, 0);
    await expect(toolbar).toBeVisible();
    await tap(
      page,
      toolbar.getByRole('button', { name: exact(label(locale, 'reader.selection.addNote')) }),
    );
    await page.locator('textarea').first().fill(noteText);
    await page.getByRole('button', { name: exact(label(locale, 'reader.note.save')) }).click();
    await expect(page.locator('.ag-article mark.ag-annotation')).toHaveCount(marksBefore + 2);
    await shot(page, testInfo, 'live-04-annotated');

    // ── 7. progress ─────────────────────────────────────────────────────────
    // imported articles are long and their photographs load lazily, so the page grows while it is scrolled:
    // scroll again until the height has settled, as a reader would
    for (let i = 0; i < 4; i += 1) {
      await scrollReader(page, 0.55);
      await page.waitForTimeout(1_200);
    }
    await page.waitForTimeout(4_000); // debounce + request
    const ratioBeforeReload = await readerScrollRatio(page);
    expect(ratioBeforeReload).toBeGreaterThan(0.3);
    await shot(page, testInfo, 'live-05-scrolled');

    // what the SERVER now holds (independent of the UI)
    const session = await loginReader(reader);
    tokens.push(session.tokens.accessToken);
    expect((await myFavorites(session.tokens.accessToken)).map((f) => f.pattern.id)).toContain(
      pattern.id,
    );
    expect(
      (await myHighlights(session.tokens.accessToken)).filter((h) => h.patternId === pattern.id),
    ).toHaveLength(1);
    const notes = (await myNotes(session.tokens.accessToken)).filter(
      (n) => n.patternId === pattern.id,
    );
    expect(notes).toHaveLength(1);
    expect(notes[0]?.body).toBe(noteText);
    const progress = await myProgress(session.tokens.accessToken, pattern.id);
    expect(progress.scrollRatio).toBeGreaterThan(0.3);

    // ── 8. reload = application restart: memory-only tokens are gone ────────
    await page.reload();
    await settle(page);
    await page.goto('/auth/login');
    await page.locator('input[type="email"]').fill(reader.email);
    await page.locator('input[type="password"]').fill(reader.password);
    await page.locator('input[type="password"]').press('Enter');
    await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });

    await spaGoto(page, `/pattern/${pattern.id}`);
    await page.waitForSelector('.ag-article', { timeout: 30_000 });
    // everything personal came back from the server
    await expect(
      page.getByRole('button', { name: exact(label(locale, 'reader.topbar.saved')) }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.ag-article mark.ag-annotation')).toHaveCount(marksBefore + 2, {
      timeout: 20_000,
    });
    await expect
      .poll(async () => readerScrollRatio(page), {
        timeout: 20_000,
        message: 'reading position restored',
      })
      .toBeGreaterThan(0.2);
    await shot(page, testInfo, 'live-06-after-restart');

    // ── 9. privacy: another reader cannot see or touch these notes ──────────
    const other = await registerReader(stranger, locale);
    tokens.push(other.tokens.accessToken);
    expect(await myNotes(other.tokens.accessToken)).toHaveLength(0);
    expect(await myHighlights(other.tokens.accessToken)).toHaveLength(0);
    const noteId = notes[0]?.id ?? '';
    expect(await rawNoteStatus(other.tokens.accessToken, 'DELETE', noteId)).toBe(404);
    expect(
      await rawNoteStatus(other.tokens.accessToken, 'PUT', noteId, {
        patternId: pattern.id,
        anchor: notes[0]?.anchor,
        body: 'overwritten by a stranger',
        color: 'yellow',
      }),
    ).not.toBe(200);
    const stillMine = (await myNotes(session.tokens.accessToken)).find((n) => n.id === noteId);
    expect(stillMine?.body, 'the original note is untouched').toBe(noteText);
  } finally {
    // clean up real records: deleting the account removes every private row
    for (const token of tokens) await deleteReader(token).catch(() => undefined);
  }
});

test('reader: unauthenticated and bad-credential states are real', async ({ page }, testInfo) => {
  const locale = localeOf(testInfo);
  await seedPreferences(page, locale);

  await page.goto('/tabs/library');
  await page.waitForURL(/\/auth\/login/, { timeout: 15_000 });
  await expectDirection(page, locale);

  await page.locator('input[type="email"]').fill('nobody@example.test');
  await page.locator('input[type="password"]').fill('definitely-wrong-password');
  await page.locator('input[type="password"]').press('Enter');
  await expect(
    page.getByText(label(locale, 'auth.errors.invalidCredentials'), { exact: false }).first(),
  ).toBeVisible({
    timeout: 20_000,
  });
  await expectNoHorizontalOverflow(page, 'login error');
  await shot(page, testInfo, 'live-07-login-error');
});

export type { Page };
