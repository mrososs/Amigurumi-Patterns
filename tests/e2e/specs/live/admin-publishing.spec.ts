import {
  expect,
  test,
  type Browser,
  type BrowserContext,
  type Page,
  type TestInfo,
} from '@playwright/test';
import type { AdminPattern } from '@amigurumi/contracts';
import {
  ADMIN_COOKIE,
  AdminApi,
  clearLocalRateLimits,
  publicRequest,
  publicSnapshot,
  revokeAdminSession,
  ownerCredentials,
  sweepE2eLeftovers,
} from '../../helpers/admin';
import {
  COPY,
  appendToParagraph,
  createCategoryUi,
  editorSurface,
  expectSavedToast,
  insertImage,
  loginUi,
  pickFromLibrary,
  replaceStartOfParagraph,
  saveDraft,
  setMeta,
  typeArticle,
  unique,
  uploadImageUi,
} from '../../helpers/adminUi';
import {
  API_ORIGIN,
  currentTarget,
  deleteReader,
  loginReader,
  myFavorites,
  myHighlights,
  myNotes,
  myProgress,
  newReader,
  rawNoteStatus,
  registerReader,
  type TestReader,
} from '../../helpers/api';
import { exact, label } from '../../helpers/i18n';
import { localeOf, seedPreferences, settle, shot, spaGoto, type Locale } from '../../helpers/page';
import { syntheticPng } from '../../helpers/png';
import { readerScrollRatio, scrollReader, tap } from '../../helpers/reader';

/**
 * PUBLISHING JOURNEY against the REAL local Worker (see playwright.live.config.ts). Everything is a real request with
 * real D1/R2-local persistence: administrator, category, upload, editor, draft, preview, publish, the mobile reader,
 * annotations, a second revision, conflict, unpublish, archive, restore and cleanup. The Arabic run is the full journey;
 * the English run repeats the same steps.
 */
test.describe.configure({ mode: 'serial' });
// a hung control must fail fast with its name, never sit until the test timeout
test.use({ actionTimeout: 20_000, navigationTimeout: 30_000 });

let owner: AdminApi;

function log(step: string): void {
  console.log(`[journey] ${step}`);
}

test.beforeAll(() => {
  // Login (5 per 15 minutes) and registration (5 per hour) are limited per IP; this clears the LOCAL table only.
  clearLocalRateLimits();
});

test.beforeAll(async () => {
  owner = await AdminApi.owner();
  const removed = await sweepE2eLeftovers(owner);
  if (removed.length > 0) log(`swept leftovers: ${removed.join(', ')}`);
});

test.afterAll(async () => {
  // a crashed worker never reaches the journey's own cleanup: nothing may stay behind
  const api = await AdminApi.owner().catch(() => null);
  if (api) await sweepE2eLeftovers(api).catch(() => undefined);
});

/** The same session as the API helper, injected into a browser context (no extra login against the rate limit). */
async function signedInContext(browser: Browser, locale: Locale): Promise<BrowserContext> {
  const context = await browser.newContext({
    baseURL: 'http://localhost:4200',
    viewport: { width: 1440, height: 1000 },
    locale: locale === 'ar' ? 'ar-SA' : 'en-US',
  });
  await context.addCookies([
    {
      name: ADMIN_COOKIE,
      value: owner.sessionCookie,
      domain: new URL(API_ORIGIN[currentTarget()]).hostname,
      path: '/',
      httpOnly: true,
      secure: true,
      sameSite: 'Strict',
    },
  ]);
  return context;
}

const rowsOf = (copy: (typeof COPY)[Locale]) => copy.rows;

function editorPath(id: string): string {
  return `/patterns/${id}/edit`;
}

function idFromUrl(page: Page): string {
  const match = /\/patterns\/([0-9a-f-]{36})\//.exec(page.url());
  if (!match?.[1]) throw new Error(`no pattern id in ${page.url()}`);
  return match[1];
}

test('publishing journey: admin writes and publishes, readers read, annotate, survive edits, lose access on unpublish', async ({
  page,
  browser,
}, testInfo) => {
  test.setTimeout(600_000);
  const locale = localeOf(testInfo);
  const copy = COPY[locale];
  const tag = unique();
  const title = `${copy.titleBase} ${tag}`;
  const slug = `e2e-${tag}`;
  const category = {
    nameEn: `E2E Category ${tag}`,
    nameAr: `قسم الاختبار ${tag}`,
    slug: `e2e-cat-${tag}`,
  };
  const categoryName = locale === 'ar' ? category.nameAr : category.nameEn;
  const image = { name: `e2e-bunny-${tag}.png`, ...syntheticPng(960, 1200, 0.9) };

  const before = await publicSnapshot();
  const readers: { reader: TestReader; token: string }[] = [];
  let patternId: string | null = null;
  let mobile: BrowserContext | null = null;
  const ownerLate = owner;

  try {
    // ── 1. sign in through the login UI ────────────────────────────────────────────────────────────
    await seedPreferences(page, locale);
    await page.goto('/login');
    await settle(page);
    await shot(page, testInfo, 'admin-00-login');
    await loginUi(page, ownerCredentials());
    await expect(page).not.toHaveURL(/\/login/);
    await shot(page, testInfo, 'admin-01-signed-in');

    log('2 category');
    // ── 2. category through the Categories UI ──────────────────────────────────────────────────────
    await createCategoryUi(page, locale, category);
    const createdCategory = await owner.getCategoryBySlug(category.slug);
    expect(createdCategory, 'the category exists on the server').toBeDefined();
    expect(createdCategory?.name).toEqual({ ar: category.nameAr, en: category.nameEn });
    await shot(page, testInfo, 'admin-02-category-created');

    log('3 upload');
    // ── 3. upload the cover through the Media UI (target → PUT bytes → complete) ───────────────────
    await uploadImageUi(page, locale, image, {
      altAr: 'صورة اصطناعية للغلاف',
      altEn: 'Synthetic cover image',
      source: 'Synthetic e2e image',
    });
    const asset = await owner.findMedia(image.name);
    expect(asset, 'the uploaded asset is in the library').toBeDefined();
    expect(asset?.license.status).toBe('confirmed');
    expect(asset?.mimeType).toBe('image/png');
    expect(asset?.width).toBe(image.width);
    expect(asset?.height).toBe(image.height);
    expect(asset?.altText).toEqual({ ar: 'صورة اصطناعية للغلاف', en: 'Synthetic cover image' });
    // the real bytes are served back (admin cookie: the asset is still a draft)
    const variant = asset?.variants[0]?.url ?? '';
    const served = await fetch(variant, {
      headers: { Cookie: `${ADMIN_COOKIE}=${owner.sessionCookie}` },
    });
    expect(served.status, 'the stored image is readable by an administrator').toBe(200);
    expect(served.headers.get('content-type')).toMatch(/^image\//);
    await page.goto('/media');
    await expect(page.getByRole('button', { name: new RegExp(image.name) })).toBeVisible();
    await shot(page, testInfo, 'admin-03-media-uploaded');

    log('4 editor meta');
    // ── 4. new pattern in the editor: metadata, cover from the library ─────────────────────────────
    await page.goto('/patterns/new');
    await expect(editorSurface(page)).toBeVisible();
    await setMeta(page, locale, {
      title,
      slug,
      categoryName,
      summary: copy.summary,
      designer: copy.designer,
      designerUrl: 'https://example.com/e2e-designer',
      credit: copy.credit,
      creditUrl: 'https://example.com/e2e-source',
    });
    await page
      .getByRole('button', { name: new RegExp(`^${label(locale, 'adminEditor.cover.add')}`) })
      .click();
    await pickFromLibrary(page, image.name);
    await expect(page.locator('.ed-cover img.ed-cover__img')).toBeVisible();

    log('5 article');
    // ── 5. the article in Tiptap, typed ─────────────────────────────────────────────────────────────
    await typeArticle(page, locale, copy);
    await insertImage(page, locale, image.name, copy);

    const body = editorSurface(page);
    await expect(body.locator('h2')).toHaveCount(2);
    await expect(body.locator('ul > li')).toHaveCount(copy.materialsItems.length);
    await expect(body.locator('ol > li')).toHaveCount(3);
    await expect(body.locator('ol .ag-stitch').first()).toBeVisible();
    await expect(body.locator('aside[data-callout]')).toHaveCount(1);
    await expect(body.locator('table')).toHaveCount(1);
    await expect(page.locator('.ed-validation')).toContainText(
      label(locale, 'adminEditor.validation.valid'),
    );
    // a tall viewport instead of fullPage: the shell has a fixed sidebar and header that fullPage stitching misplaces
    await page.setViewportSize({ width: 1440, height: 2300 });
    await page.evaluate(() => {
      window.scrollTo(0, 0);
    });
    await shot(page, testInfo, 'admin-04-editor-article');
    await page.setViewportSize({ width: 1440, height: 1000 });

    log('6 save');
    // ── 6. explicit Save → draft. Server-side assertions ───────────────────────────────────────────
    await saveDraft(page, locale);
    await expectSavedToast(page, locale);
    await page.waitForURL(/\/patterns\/[0-9a-f-]{36}\/edit/);
    patternId = idFromUrl(page);

    const draft = await owner.getPattern(patternId);
    expect(draft.status).toBe('draft');
    expect(draft.title).toBe(title);
    expect(draft.slug).toBe(slug);
    expect(draft.locale).toBe(locale);
    expect(draft.categoryId).toBe(createdCategory?.id);
    expect(draft.coverMediaId).toBe(asset?.id);
    expect(draft.difficulty).toBe('easy');
    expect(draft.designer).toEqual({
      name: copy.designer,
      url: 'https://example.com/e2e-designer',
    });
    expect(draft.credits).toEqual([{ label: copy.credit, url: 'https://example.com/e2e-source' }]);
    expect(draft.article.revision).toBeGreaterThanOrEqual(1);
    const blocks = draft.article.content.content;
    expect(blocks.filter((b) => b.type === 'heading').map((b) => textOf(b))).toEqual([
      copy.materials,
      copy.instructions,
    ]);
    const bullets = blocks.find((b) => b.type === 'bulletList');
    expect(bullets?.type === 'bulletList' && bullets.content.length).toBe(
      copy.materialsItems.length,
    );
    const ordered = blocks.find((b) => b.type === 'orderedList');
    expect(ordered?.type === 'orderedList' && ordered.content.map((li) => textOf(li))).toEqual(
      rowsOf(copy).map((row) => row.replace(/\s+/g, ' ')),
    );
    expect(JSON.stringify(ordered)).toContain('"type":"stitch"');
    const imageBlock = blocks.find((b) => b.type === 'image');
    expect(imageBlock?.type === 'image' && imageBlock.attrs).toMatchObject({
      mediaId: asset?.id,
      alt: copy.imageAlt,
      caption: copy.imageCaption,
    });
    expect(blocks.some((b) => b.type === 'callout')).toBe(true);
    expect(blocks.some((b) => b.type === 'table')).toBe(true);
    const revisionAfterSave = draft.article.revision;

    // the draft is invisible to readers
    expect((await publicRequest(`/patterns/${patternId}`)).status).toBe(404);
    const draftSnapshot = await publicSnapshot();
    expect(draftSnapshot.list).not.toContain(patternId);
    expect(draftSnapshot.home).not.toContain(patternId);
    expect((await publicRequest(`/patterns/search?q=${tag}&locale=${locale}`)).json).toMatchObject({
      items: [],
    });

    log('7 preview');
    // ── 7. live phone preview, then the preview page ───────────────────────────────────────────────
    await page.getByRole('tab', { name: label(locale, 'adminEditor.side.preview') }).click();
    const live = page.locator('.ed-live .ed-reader');
    await expect(live.locator('article.ag-article h2')).toHaveText([
      copy.materials,
      copy.instructions,
    ]);
    await expect(live.locator('article ol > li')).toHaveCount(3);
    await expect(live.locator('article ul > li')).toHaveCount(copy.materialsItems.length);
    for (const [index, row] of copy.rows.entries()) {
      await expect(live.locator('article ol > li').nth(index)).toContainText(row);
    }
    await expect(live.locator('article figure img')).toBeVisible();
    await expect(live.locator('.ed-reader__title')).toHaveText(title);
    await shot(page, testInfo, 'admin-05-live-preview');

    await page
      .getByRole('link', { name: exact(label(locale, 'adminEditor.header.preview')) })
      .click();
    await page.waitForURL(/\/preview$/);
    const full = page.locator('.pv-page .ed-reader');
    await expect(full.locator('article.ag-article h2')).toHaveText([
      copy.materials,
      copy.instructions,
    ]);
    await expect(full.locator('article ol > li')).toHaveCount(3);
    await expect(full.locator('article figure img')).toBeVisible();
    await expect(full.locator('article figure figcaption')).toHaveText(copy.imageCaption);
    await shot(page, testInfo, 'admin-06-preview-page');

    log('8 publish');
    // ── 8. publish through the dialog ───────────────────────────────────────────────────────────────
    await page.goto(editorPath(patternId));
    await expect(editorSurface(page)).toBeVisible();
    await page.getByRole('button', { name: exact(label(locale, 'actions.publish')) }).click();
    const publishDialog = page.getByRole('dialog');
    await expect(publishDialog.locator('li[data-check="server"][data-level="pass"]')).toBeVisible({
      timeout: 30_000,
    });
    await expect(publishDialog.locator('li[data-check="cover"]')).toHaveAttribute(
      'data-level',
      'pass',
    );
    await expect(publishDialog.locator('li[data-check="article"]')).toHaveAttribute(
      'data-level',
      'pass',
    );
    await expect(publishDialog.locator('li[data-check="blocked"]')).toHaveAttribute(
      'data-level',
      'pass',
    );
    await expect(publishDialog.locator('li[data-check="licence"]')).toHaveAttribute(
      'data-level',
      'pass',
    );
    await shot(page, testInfo, 'admin-07-publish-dialog');
    await publishDialog
      .getByRole('button', { name: exact(label(locale, 'adminEditor.publish.confirm')) })
      .click();
    await expect(page.locator('.ed-toasts')).toContainText(
      label(locale, 'adminEditor.toast.published'),
    );
    const published = await owner.getPattern(patternId);
    expect(published.status).toBe('published');
    expect(published.publishedAt).not.toBeNull();
    expect(published.article.revision).toBe(revisionAfterSave);

    // public API now serves it
    const publicDetail = await publicRequest(`/patterns/${patternId}`);
    expect(publicDetail.status).toBe(200);
    const publicArticle = (publicDetail.json as { article: AdminPattern['article'] }).article;
    expect(publicArticle.revision).toBe(revisionAfterSave);
    const liveSnapshot = await publicSnapshot();
    expect(liveSnapshot.list).toContain(patternId);

    log('9 mobile');
    // ── 9. the mobile app: a guest finds it, reads it, changes appearance, contents, search ────────
    mobile = await newMobileContext(browser, locale);
    const m = await mobile.newPage();
    await seedPreferences(m, locale);
    await m.goto('/tabs/home');
    await settle(m);
    const card = m.locator(`[href="/pattern/${patternId}"]`).first();
    await expect(card, 'the newly published pattern appears on Home').toBeVisible({
      timeout: 30_000,
    });
    await expect(m.getByText(title).first()).toBeVisible();
    await shot(m, testInfo, 'mobile-01-discovery-home');
    await m.goto(`/search?q=${encodeURIComponent(tag)}`);
    await expect(m.locator(`[href="/pattern/${patternId}"]`).first()).toBeVisible({
      timeout: 30_000,
    });

    await m.goto(`/pattern/${patternId}`);
    await m.waitForSelector('.ag-article', { timeout: 30_000 });
    await assertArticle(m, copy, title);
    await shot(m, testInfo, 'mobile-02-article');
    await appearanceAndContents(m, locale, copy, testInfo);

    log('10 reader');
    // ── 10. a fresh reader: save, highlight, note, progress, restart, privacy ───────────────────────
    const reader = newReader(`pub-${locale}`);
    const stranger = newReader(`stranger-${locale}`);
    await m.goto('/auth/register');
    await m.locator('input[autocomplete="name"]').fill(reader.displayName);
    await m.locator('input[type="email"]').fill(reader.email);
    await m.locator('input[type="password"]').fill(reader.password);
    await m.getByRole('checkbox').check();
    await m.getByRole('button', { name: exact(label(locale, 'auth.register.submit')) }).click();
    await m.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
    const session = await loginReader(reader);
    readers.push({ reader, token: session.tokens.accessToken });

    await spaGoto(m, `/pattern/${patternId}`);
    await m.waitForSelector('.ag-article', { timeout: 30_000 });
    await m.getByRole('button', { name: exact(label(locale, 'reader.topbar.save')) }).click();
    await expect(
      m.getByRole('button', { name: exact(label(locale, 'reader.topbar.saved')) }),
    ).toBeVisible();

    const toolbarM = m.getByRole('toolbar');
    const quote2 = await selectStartOfRow(m, copy.rowStarts[1]);
    await expect(toolbarM).toBeVisible();
    await tap(
      m,
      toolbarM.getByRole('button', { name: exact(label(locale, 'reader.selection.highlight')) }),
    );
    await expect(m.locator('.ag-article mark.ag-annotation')).toHaveCount(1);
    await expect(toolbarM).toBeHidden();

    const noteText = `e2e note ${tag}`;
    const quote3 = await selectStartOfRow(m, copy.rowStarts[2]);
    await expect(toolbarM).toBeVisible();
    await tap(
      m,
      toolbarM.getByRole('button', { name: exact(label(locale, 'reader.selection.addNote')) }),
    );
    await m.locator('textarea').first().fill(noteText);
    await m.getByRole('button', { name: exact(label(locale, 'reader.note.save')) }).click();
    await expect(m.locator('.ag-article mark.ag-annotation')).toHaveCount(2);
    await shot(m, testInfo, 'mobile-03-annotated');

    await scrollReader(m, 0.6);
    await m.waitForTimeout(4_000);
    expect(await readerScrollRatio(m)).toBeGreaterThan(0.2);

    const token = session.tokens.accessToken;
    expect((await myFavorites(token)).map((f) => f.pattern.id)).toContain(patternId);
    const highlights = (await myHighlights(token)).filter((h) => h.patternId === patternId);
    expect(highlights).toHaveLength(1);
    expect(highlights[0]?.anchor.quote).toBe(quote2);
    const notes = (await myNotes(token)).filter((n) => n.patternId === patternId);
    expect(notes).toHaveLength(1);
    expect(notes[0]?.body).toBe(noteText);
    expect(notes[0]?.anchor.quote).toBe(quote3);
    expect(notes[0]?.anchor.articleRevision).toBe(revisionAfterSave);
    expect((await myProgress(token, patternId)).scrollRatio).toBeGreaterThan(0.2);

    // restart: memory-only tokens are gone, everything personal comes back from the server
    await signInAgain(m, reader);
    await spaGoto(m, `/pattern/${patternId}`);
    await m.waitForSelector('.ag-article', { timeout: 30_000 });
    await expect(
      m.getByRole('button', { name: exact(label(locale, 'reader.topbar.saved')) }),
    ).toBeVisible({ timeout: 20_000 });
    await expect(m.locator('.ag-article mark.ag-annotation')).toHaveCount(2, { timeout: 20_000 });
    await expect.poll(async () => readerScrollRatio(m), { timeout: 20_000 }).toBeGreaterThan(0.1);

    // a second reader (API) cannot list, delete or overwrite those notes
    const other = await registerReader(stranger, locale);
    readers.push({ reader: stranger, token: other.tokens.accessToken });
    expect(await myNotes(other.tokens.accessToken)).toHaveLength(0);
    expect(await myHighlights(other.tokens.accessToken)).toHaveLength(0);
    const noteId = notes[0]?.id ?? '';
    expect(await rawNoteStatus(other.tokens.accessToken, 'GET', noteId)).toBe(404);
    expect(await rawNoteStatus(other.tokens.accessToken, 'DELETE', noteId)).toBe(404);
    expect(
      await rawNoteStatus(other.tokens.accessToken, 'PUT', noteId, {
        patternId,
        anchor: notes[0]?.anchor,
        body: 'overwritten by a stranger',
        color: 'yellow',
      }),
    ).toBe(404);
    expect((await myNotes(token)).find((n) => n.id === noteId)?.body).toBe(noteText);

    log('11 revision');
    // ── 11. second revision: the edited row, exact vs orphaned annotations ──────────────────────────
    await page.goto(editorPath(patternId));
    await expect(editorSurface(page)).toBeVisible();
    await replaceStartOfParagraph(
      page,
      copy.row3Word,
      Array.from(copy.row3Word).length,
      copy.row3Replacement,
    );
    await expect(editorSurface(page)).toContainText(copy.row3Replacement);
    await page
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.saveChanges')) })
      .click();
    await expectSavedToast(page, locale);
    const second = await owner.getPattern(patternId);
    expect(second.status).toBe('published');
    expect(second.article.revision).toBe(revisionAfterSave + 1);
    const list = second.article.content.content.find((b) => b.type === 'orderedList');
    const row3Now = list?.type === 'orderedList' ? textOf(list.content[2]) : '';
    expect(row3Now.startsWith(copy.row3Replacement)).toBe(true);

    await signInAgain(m, reader);
    await spaGoto(m, `/pattern/${patternId}`);
    await m.waitForSelector('.ag-article', { timeout: 30_000 });
    // the highlight on the unchanged row is still drawn, exactly; the note on the changed text is not drawn
    await expect(m.locator('.ag-article mark.ag-annotation')).toHaveCount(1, { timeout: 20_000 });
    await expect(m.locator('.ag-article mark.ag-annotation')).toHaveText(quote2.trim());
    await spaGoto(m, `/pattern/${patternId}/notes`);
    await expect(
      m.getByText(label(locale, 'reader.notes.locationChanged'), { exact: false }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(m.getByText(noteText)).toBeVisible();
    await shot(m, testInfo, 'mobile-04-notes-orphaned');

    // revision conflict: change the article behind the editor's back, then save in the UI
    await page.goto(editorPath(patternId));
    await expect(editorSurface(page)).toBeVisible();
    const behind = await owner.getPattern(patternId);
    const behindArticle = structuredClone(behind.article);
    const firstHeading = behindArticle.content.content.find((b) => b.type === 'heading');
    if (firstHeading?.type !== 'heading' || !firstHeading.content?.[0])
      throw new Error('no heading');
    const heading = firstHeading.content[0];
    if (heading.type !== 'text') throw new Error('heading is not text');
    heading.text = `${heading.text} (api)`;
    behindArticle.revision = behind.article.revision + 1;
    const theirs = await owner.updatePattern(patternId, {
      article: behindArticle,
      expectedRevision: behind.article.revision,
    });
    await appendToParagraph(page, copy.rowStarts[0], ' (mine)');
    await page
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.saveChanges')) })
      .click();
    const conflict = page.getByRole('alertdialog');
    await expect(conflict).toContainText(label(locale, 'adminEditor.conflict.title'));
    await shot(page, testInfo, 'admin-08-conflict-dialog');
    await conflict
      .getByRole('button', { name: exact(label(locale, 'adminEditor.conflict.keep')) })
      .click();
    await expect(conflict).toBeHidden({ timeout: 20_000 });
    await expect(page.locator('.ed-toasts')).toContainText(
      label(locale, 'adminEditor.toast.saved'),
    );
    const mine = await owner.getPattern(patternId);
    expect(mine.article.revision).toBe(theirs.article.revision + 1);
    expect(JSON.stringify(mine.article.content)).toContain('(mine)');
    expect(JSON.stringify(mine.article.content)).not.toContain('(api)');

    log('12 unpublish');
    // ── 12. unpublish, archive, restore ──────────────────────────────────────────────────────────────
    await page
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.unpublish')) })
      .click();
    await expect(page.locator('.ed-toasts')).toContainText(
      label(locale, 'adminEditor.toast.unpublished'),
    );
    expect((await owner.getPattern(patternId)).status).toBe('draft');
    expect((await publicRequest(`/patterns/${patternId}`)).status).toBe(404);
    expect((await publicSnapshot()).list).not.toContain(patternId);

    // FINDING (recorded, not worked around silently): public catalogue GETs carry `Cache-Control: public, max-age=60`, so a
    // browser that loaded Home within the last minute keeps listing the unpublished pattern. Evidence is attached as an
    // annotation; the absence checks below use a context with an empty HTTP cache, which shows the server's state.
    await m.goto('/tabs/home');
    await settle(m);
    await expect(m.locator('[href^="/pattern/"]').first()).toBeVisible({ timeout: 30_000 });
    const staleLinks = await m.locator(`[href="/pattern/${patternId}"]`).count();
    if (staleLinks > 0) {
      testInfo.annotations.push({
        type: 'finding',
        description: `Home still listed the unpublished pattern (${String(staleLinks)} links) in a browser that had loaded it within max-age=60`,
      });
    }
    await mobile.close();
    mobile = await newMobileContext(browser, locale);
    const m2 = await mobile.newPage();
    await seedPreferences(m2, locale);
    await m2.goto('/tabs/home');
    await settle(m2);
    await expect(m2.locator('[href^="/pattern/"]').first()).toBeVisible({ timeout: 30_000 });
    await expect(m2.locator(`[href="/pattern/${patternId}"]`)).toHaveCount(0);
    await m2.goto('/tabs/explore');
    await settle(m2);
    await expect(m2.locator(`[href="/pattern/${patternId}"]`)).toHaveCount(0);

    // the reader's private data stays; the library shows the pattern as unavailable
    expect((await myNotes(token)).filter((n) => n.patternId === patternId)).toHaveLength(1);
    await signInAgain(m2, reader);
    await spaGoto(m2, '/tabs/library');
    await m2.getByRole('tab', { name: exact(label(locale, 'library.tabs.saved')) }).click();
    // DEFECT (backend/mobile contract gap, recorded): GET /me/favorites filters on status = published (library.ts
    // listFavorites), so the saved pattern silently disappears; the mobile Saved tab has an "unavailable" card state
    // (pattern.status !== 'published') that the API can therefore never trigger.
    await expect(m2.getByRole('status')).toBeVisible({ timeout: 20_000 });
    await expect(m2.locator(`[href="/pattern/${patternId}"]`)).toHaveCount(0);
    const savedAfter = (await myFavorites(token)).map((f) => f.favorite.patternId);
    expect(
      savedAfter.includes(patternId),
      'unpublished pattern is dropped from /me/favorites',
    ).toBe(false);
    testInfo.annotations.push({
      type: 'defect',
      description:
        'GET /me/favorites omits unpublished patterns, so the mobile Saved tab never shows its "Pattern unavailable" card',
    });
    // the notes survive and their group heading says the pattern is unavailable
    await m2.getByRole('tab', { name: exact(label(locale, 'library.tabs.reading')) }).click();
    await m2.getByRole('button', { name: exact(label(locale, 'library.tabs.notes')) }).click();
    await expect(
      m2.getByText(label(locale, 'library.notes.unavailablePattern'), { exact: false }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await expect(m2.getByText(noteText)).toBeVisible();
    await shot(m2, testInfo, 'mobile-05b-notes-unavailable-pattern');
    await spaGoto(m2, `/pattern/${patternId}`);
    await expect(
      m2.getByText(label(locale, 'reader.states.notFoundTitle'), { exact: false }).first(),
    ).toBeVisible({ timeout: 20_000 });
    await shot(m2, testInfo, 'mobile-05-unavailable');

    await page.reload();
    await page
      .locator('.ed-header')
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.more')) })
      .click();
    await page
      .getByRole('menuitem', { name: new RegExp(label(locale, 'adminEditor.header.archive')) })
      .click();
    const archiveDialog = page.getByRole('alertdialog');
    await expect(archiveDialog).toContainText(label(locale, 'adminEditor.lifecycle.archiveTitle'));
    await archiveDialog
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.archive')) })
      .click();
    await expect(page.locator('[data-banner="archived"]')).toBeVisible();
    expect((await owner.getPattern(patternId)).status).toBe('archived');
    expect((await publicRequest(`/patterns/${patternId}`)).status).toBe(404);
    await shot(page, testInfo, 'admin-09-archived');

    await page
      .locator('[data-banner="archived"]')
      .getByRole('button', {
        name: exact(label(locale, 'adminEditor.header.restore')),
      })
      .click();
    await page
      .getByRole('alertdialog')
      .getByRole('button', { name: exact(label(locale, 'adminEditor.header.restore')) })
      .click();
    await expect(page.locator('[data-banner="archived"]')).toBeHidden();
    expect((await owner.getPattern(patternId)).status).toBe('draft');
  } finally {
    // ── 13. cleanup: readers, pattern, media, category; then the catalogue is back to the seeded state ──
    for (const { token } of readers) await deleteReader(token).catch(() => undefined);
    await mobile?.close().catch(() => undefined);
    if (patternId) await ownerLate.deletePattern(patternId).catch(() => undefined);
    const leftoverMedia = await ownerLate.findMedia(image.name).catch(() => undefined);
    if (leftoverMedia) await ownerLate.deleteMedia(leftoverMedia.id).catch(() => undefined);
    const leftoverCategory = await ownerLate
      .getCategoryBySlug(category.slug)
      .catch(() => undefined);
    if (leftoverCategory)
      await ownerLate.deleteCategory(leftoverCategory.id).catch(() => undefined);
  }

  const after = await publicSnapshot();
  expect(after.list, 'the public catalogue is back to the seeded state').toEqual(before.list);
  expect(after.home).toEqual(before.home);
  expect(after.categories).toEqual(before.categories);
  expect(await owner.findMedia(image.name)).toBeUndefined();
  expect(await owner.patternStatus(patternId ?? '')).toBe(404);
});

// ───────────────────────────────────────────────────────────────────────────────────────────────────────
// Robustness cases (admin)
// ───────────────────────────────────────────────────────────────────────────────────────────────────────

test('expired session: acting after the session was revoked sends the administrator to sign-in with a notice', async ({
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const fresh = await AdminApi.owner(); // its own session, so revoking it does not touch the shared one
  const context = await browser.newContext({
    baseURL: 'http://localhost:4200',
    viewport: { width: 1440, height: 1000 },
    locale: locale === 'ar' ? 'ar-SA' : 'en-US',
  });
  try {
    await context.addCookies([
      {
        name: ADMIN_COOKIE,
        value: fresh.sessionCookie,
        domain: new URL(API_ORIGIN[currentTarget()]).hostname,
        path: '/',
        httpOnly: true,
        secure: true,
        sameSite: 'Strict',
      },
    ]);
    const page = await context.newPage();
    await seedPreferences(page, locale);
    await page.goto('/overview');
    await expect(page).toHaveURL(/\/overview/);
    await expect(page.locator('main, .adm-page').first()).toBeVisible();

    // a second request revokes the session on the server
    expect(await revokeAdminSession(fresh.sessionCookie)).toBe(200);

    // the next thing the administrator does needs the API: the UI must notice and explain
    await spaGoto(page, '/media');
    await page.waitForURL(/\/login/, { timeout: 30_000 });
    await expect(page.getByTestId('session-expired')).toBeVisible();
    await expect(page.getByTestId('session-expired')).toContainText(
      label(locale, 'adminMisc.login.expired'),
    );
    await shot(page, testInfo, 'admin-10-session-expired');
  } finally {
    await context.close();
  }
});

test('double submission: a double-clicked Save sends one request and one revision, a double-clicked Publish one publish', async ({
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const copy = COPY[locale];
  const tag = unique();
  const seededCategory = '0197a1f0-0000-7000-8000-00000000c001';
  const seededCover = '0197a1f0-0000-7000-8000-00000000e001';
  const created = await owner.createPattern({
    slug: `e2e-dbl-${tag}`,
    locale,
    title: `${copy.titleBase} ${tag}`,
    summary: copy.summary,
    coverMediaId: seededCover,
    categoryId: seededCategory,
    tagIds: [],
    difficulty: 'easy',
    designer: { name: copy.designer, url: null },
    credits: [],
    protected: true,
    article: {
      schemaVersion: 1,
      revision: 1,
      content: {
        type: 'doc',
        content: [
          {
            type: 'heading',
            attrs: { id: 'b_dblhead0001', level: 2 },
            content: [{ type: 'text', text: copy.materials }],
          },
          {
            type: 'paragraph',
            attrs: { id: 'b_dblpara0001' },
            content: [{ type: 'text', text: copy.rows[0] }],
          },
        ],
      },
    },
  });
  const context = await signedInContext(browser, locale);
  try {
    const page = await context.newPage();
    await seedPreferences(page, locale);
    const patches: string[] = [];
    const publishes: string[] = [];
    page.on('request', (request) => {
      if (request.method() === 'PATCH' && request.url().includes(`/admin/patterns/${created.id}`)) {
        patches.push(request.url());
      }
      if (
        request.method() === 'POST' &&
        request.url().endsWith(`/admin/patterns/${created.id}/publish`)
      ) {
        publishes.push(request.url());
      }
    });
    await page.goto(editorPath(created.id));
    await expect(editorSurface(page)).toBeVisible();
    await appendToParagraph(page, copy.rowStarts[0], ' (edited)');
    const save = page.getByRole('button', {
      name: exact(label(locale, 'adminEditor.header.save')),
    });
    await save.dblclick();
    await expectSavedToast(page, locale);
    await page.waitForTimeout(1_500);
    expect(patches, 'one PATCH for one double-click').toHaveLength(1);
    const edited = await owner.getPattern(created.id);
    expect(edited.article.revision, 'exactly one new revision').toBe(created.article.revision + 1);

    await page.getByRole('button', { name: exact(label(locale, 'actions.publish')) }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('li[data-check="server"]')).toBeVisible({ timeout: 30_000 });
    const ack = dialog.locator('.ed-ack input');
    if (await ack.count()) await ack.check();
    const confirm = dialog.getByRole('button', {
      name: exact(label(locale, 'adminEditor.publish.confirm')),
    });
    await expect(confirm).toBeEnabled({ timeout: 20_000 });
    await confirm.dblclick();
    await expect(page.locator('.ed-toasts')).toContainText(
      label(locale, 'adminEditor.toast.published'),
    );
    await page.waitForTimeout(1_000);
    expect(publishes, 'one publish request for one double-click').toHaveLength(1);
    expect((await owner.getPattern(created.id)).status).toBe('published');
    await shot(page, testInfo, 'admin-11-double-submit');
  } finally {
    await context.close();
    await owner.unpublishPattern(created.id).catch(() => undefined);
    await owner.deletePattern(created.id).catch(() => undefined);
  }
});

test('backend unavailable: translated error with Retry, never a success', async ({
  browser,
}, testInfo) => {
  const locale = localeOf(testInfo);
  const context = await signedInContext(browser, locale);
  try {
    const page = await context.newPage();
    await seedPreferences(page, locale);
    const unavailable = JSON.stringify({
      error: { code: 'unavailable', message: 'down', requestId: 'req_e2e' },
    });
    let down = true;
    await page.route('**/api/v1/admin/patterns**', (route) =>
      down
        ? route.fulfill({ status: 503, contentType: 'application/json', body: unavailable })
        : route.continue(),
    );

    // the list
    await page.goto('/patterns');
    await expect(page.getByText(label(locale, 'errors.unavailable')).first()).toBeVisible({
      timeout: 30_000,
    });
    const retry = page.getByRole('button', { name: exact(label(locale, 'actions.retry')) }).first();
    await expect(retry).toBeVisible();
    await shot(page, testInfo, 'admin-12-unavailable-list');
    await retry.click();
    await expect(page.getByText(label(locale, 'errors.unavailable')).first()).toBeVisible();

    // the editor: saving while the API is down is reported, not simulated
    await page.goto('/patterns/new');
    await expect(editorSurface(page)).toBeVisible();
    const seededName = locale === 'ar' ? 'حيوانات' : 'Animals';
    await setMeta(page, locale, {
      title: `unavailable ${unique()}`,
      slug: `e2e-down-${unique()}`,
      categoryName: seededName,
      summary: 'x',
      designer: 'D',
      designerUrl: 'https://example.com/d',
      credit: 'C',
      creditUrl: 'https://example.com/c',
    });
    await editorSurface(page).click();
    await page.keyboard.type('## Heading');
    await page.keyboard.press('Enter');
    await page.keyboard.type('Some text');
    await saveDraft(page, locale);
    const banner = page.locator('[data-banner="save-failed"]');
    await expect(banner).toBeVisible({ timeout: 20_000 });
    await expect(banner).toContainText(label(locale, 'errors.unavailable'));
    await expect(
      banner.getByRole('button', { name: exact(label(locale, 'actions.retry')) }),
    ).toBeVisible();
    await expect(page.locator('.ed-toasts')).not.toContainText(
      label(locale, 'adminEditor.toast.saved'),
    );
    await expect(page).toHaveURL(/\/patterns\/new/);
    await shot(page, testInfo, 'admin-13-unavailable-save');

    // back online: the same Retry now creates it (one pattern), then it is cleaned up
    down = false;
    await banner.getByRole('button', { name: exact(label(locale, 'actions.retry')) }).click();
    await page.waitForURL(/\/patterns\/[0-9a-f-]{36}\/edit/, { timeout: 30_000 });
    const id = idFromUrl(page);
    expect((await owner.getPattern(id)).status).toBe('draft');
    await owner.deletePattern(id);
  } finally {
    await context.close();
  }
});

// ───────────────────────────────────────────────────────────────────────────────────────────────────────
// helpers local to this journey
// ───────────────────────────────────────────────────────────────────────────────────────────────────────

/** Plain text of a document node (text nodes, hard breaks as spaces), whitespace collapsed. */
function textOf(node: unknown): string {
  const visit = (n: unknown): string => {
    const o = n as { type?: string; text?: string; content?: unknown[] };
    if (o.type === 'text') return o.text ?? '';
    if (o.type === 'hardBreak') return ' ';
    return (o.content ?? []).map(visit).join('');
  };
  return visit(node).replace(/\s+/g, ' ').trim();
}

/** A REAL DOM selection of the first characters of the article row that starts with `start` (what a long-press makes). */
async function selectStartOfRow(page: Page, start: string, length = 8): Promise<string> {
  const quote = await page.evaluate(
    ({ start: s, length: len }) => {
      const p = Array.from(document.querySelectorAll<HTMLElement>('.ag-article .ag-p')).find(
        (el) =>
          el.textContent.trim().startsWith(s) &&
          el.firstChild?.nodeType === 3 &&
          !el.querySelector('mark.ag-annotation'),
      );
      const text = p?.firstChild;
      if (!p || !text) return null;
      p.scrollIntoView({ block: 'center' });
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, Math.min(len, text.textContent?.length ?? 0));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return range.toString();
    },
    { start, length },
  );
  expect(quote, `an article row starting with "${start}"`).toBeTruthy();
  return quote ?? '';
}

/** Reload = application restart (memory-only tokens are lost): sign in through the UI again. */
function newMobileContext(browser: Browser, locale: Locale): Promise<BrowserContext> {
  return browser.newContext({
    baseURL: 'http://localhost:8100',
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    locale: locale === 'ar' ? 'ar-SA' : 'en-US',
  });
}

async function signInAgain(page: Page, reader: TestReader): Promise<void> {
  await page.reload();
  await settle(page);
  await page.goto('/auth/login');
  await page.locator('input[type="email"]').fill(reader.email);
  await page.locator('input[type="password"]').fill(reader.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
}

async function assertArticle(m: Page, copy: (typeof COPY)[Locale], title: string): Promise<void> {
  const article = m.locator('.ag-article');
  await expect(m.locator('.ag-hero__title')).toHaveText(title);
  await expect(article.locator('h2.ag-heading')).toHaveText([copy.materials, copy.instructions]);
  await expect(article.locator('ul.ag-list > li')).toHaveCount(copy.materialsItems.length);
  for (const [index, item] of copy.materialsItems.entries()) {
    await expect(article.locator('ul.ag-list > li').nth(index)).toContainText(item);
  }
  const rows = article.locator('ol.ag-list > li');
  await expect(rows).toHaveCount(3);
  for (const [index, row] of copy.rows.entries()) {
    await expect(rows.nth(index)).toContainText(row);
    await expect(rows.nth(index).locator('.ag-stitch').last()).toBeVisible();
  }
  await expect(rows.nth(0).locator('.ag-stitch', { hasText: '(6)' })).toHaveCount(1);
  await expect(rows.nth(1).locator('.ag-stitch', { hasText: '(12)' })).toHaveCount(1);
  await expect(rows.nth(2).locator('.ag-stitch', { hasText: '*6' })).toHaveCount(1);
  await expect(rows.nth(2).locator('.ag-stitch', { hasText: '(18)' })).toHaveCount(1);
  await expect(article.locator('aside.ag-callout')).toContainText(copy.callout);
  await expect(article.locator('table.ag-table th').first()).toHaveText(copy.tableCells[0] ?? '');

  // the inline image: the real file from the public media route (or, if it 404s, the labelled placeholder)
  const figure = article.locator('figure.ag-figure');
  await figure.scrollIntoViewIfNeeded();
  await expect(figure.locator('figcaption')).toHaveText(copy.imageCaption);
  const img = figure.locator('img');
  await expect(img, 'the published image loads (not the labelled placeholder)').toHaveCount(1);
  await expect
    .poll(() => img.evaluate((el) => (el as HTMLImageElement).naturalWidth), { timeout: 30_000 })
    .toBeGreaterThan(0);
  await expect(img).toHaveAttribute('alt', copy.imageAlt);

  // credits
  const credits = m.locator('#credits');
  await credits.scrollIntoViewIfNeeded();
  await expect(credits).toContainText(copy.credit);
  await expect(m.locator('.ag-end')).toContainText(copy.designer);
}

async function appearanceAndContents(
  m: Page,
  locale: Locale,
  copy: (typeof COPY)[Locale],
  testInfo: TestInfo,
): Promise<void> {
  const article = m.locator('.ag-article');
  const size = () =>
    article.evaluate((el) => getComputedStyle(el).getPropertyValue('--ag-reading-size').trim());
  const bg = () =>
    article.evaluate((el) => getComputedStyle(el).getPropertyValue('--ag-bg').trim());
  const sizeBefore = await size();
  await scrollReader(m, 0);

  await tap(m, m.getByRole('button', { name: exact(label(locale, 'reader.topbar.appearance')) }));
  await m.waitForTimeout(900); // the bottom sheet slides in; a tap during the animation misses
  const larger = m.getByRole('button', { name: exact(label(locale, 'reader.appearance.larger')) });
  for (let i = 0; i < 3; i += 1) {
    const previous = await size();
    await tap(m, larger);
    await expect.poll(size, { timeout: 5_000 }).not.toBe(previous);
  }
  await tap(m, m.getByRole('radio', { name: new RegExp(label(locale, 'theme.sepia')) }));
  await expect.poll(size, { timeout: 10_000 }).not.toBe(sizeBefore);
  const expected = locale === 'ar' ? '20.5px' : '22px';
  expect(await size(), 'font size +3 steps is applied as a CSS variable').toBe(expected);
  expect((await bg()).toLowerCase(), 'sepia colours are applied').toBe('#f3e7d0');
  // NOT the shared `shot` helper: its `animations: 'disabled'` cancels Ionic's running sheet animation, which throws the
  // modal into a half-dismissed state (wrapper off-screen, host still covering the page). Test-harness effect, not an app bug.
  await m.screenshot({
    path: `screenshots/${testInfo.project.name}/mobile-02b-appearance-sepia.png`,
    animations: 'allow',
  });
  await tap(m, m.getByRole('button', { name: exact(label(locale, 'actions.close')) }));
  await m.waitForTimeout(900); // the sheet slides out (its DOM stays mounted)

  await expect(m.locator('ion-modal.show-modal')).toHaveCount(0, { timeout: 10_000 });
  await tap(m, m.getByRole('button', { name: exact(label(locale, 'reader.topbar.contents')) }));
  await m.waitForTimeout(900);
  const sheet = m.locator('.ag-toc-sheet__list');
  await expect(sheet.locator('.ag-toc__text')).toHaveText([copy.materials, copy.instructions]);
  const search = m.getByRole('searchbox', { name: label(locale, 'reader.contents.search') });
  await search.fill(copy.searchWord);
  await expect(m.locator('.ag-toc-sheet__hit').first()).toContainText(copy.searchWord.slice(0, 4));
  await m.locator('.ag-toc-sheet__hit').first().click();
}
