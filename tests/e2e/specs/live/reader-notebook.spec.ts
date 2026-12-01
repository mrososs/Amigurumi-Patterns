import { expect, test, type Page } from '@playwright/test';
import {
  currentTarget,
  deleteReader,
  loginReader,
  newReader,
  registerReader,
  type TestReader,
} from '../../helpers/api';
import { clearLocalRateLimits } from '../../helpers/admin';
import { exact, label } from '../../helpers/i18n';
import {
  expectDirection,
  expectNoHorizontalOverflow,
  localeOf,
  seedPreferences,
  settle,
  shot,
  spaGoto,
  type Locale,
} from '../../helpers/page';
import {
  createNotebookNoteViaApi,
  getNotebookNote,
  listNotebook,
  notebookStatus,
  notebookSummary,
  notebookSummaryStatus,
} from '../../helpers/notebook';

/**
 * My Notebook (دفتر ملاحظاتي): the client's 18-step acceptance workflow against the REAL API (local Worker or staging;
 * see playwright.live.config.ts). Real rows are created and deleted. Tokens live in memory only, so a page reload is a
 * real application restart: everything that comes back after it came from the server.
 *
 * The Worker answered 404 for `GET /me/notebook/summary` until Track B shipped the notebook endpoints. This spec checks
 * that first and SKIPS with a clear message instead of failing, so it can be run later with:
 *
 *   E2E_TARGET=local pnpm --filter @amigurumi/e2e exec playwright test -c playwright.live.config.ts reader-notebook
 *
 * Controls are selected by their real labels (`label(locale, key)`), in Arabic and in English.
 */
test.describe.configure({ mode: 'serial' });

const escape = (text: string): string => text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
const startsWith = (text: string): RegExp => new RegExp(`^\\s*${escape(text)}`, 'u');

/** Local calendar date `days` from now, as `YYYY-MM-DD` (what a date input holds). */
function isoDate(days: number): string {
  const date = new Date(Date.now() + days * 86_400_000);
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${String(date.getFullYear())}-${month}-${day}`;
}

async function signInThroughUi(page: Page, reader: TestReader): Promise<void> {
  await page.goto('/auth/login');
  await page.locator('input[type="email"]').fill(reader.email);
  await page.locator('input[type="password"]').fill(reader.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL(/\/tabs\/home/, { timeout: 30_000 });
}

async function openNotesTab(page: Page, locale: Locale): Promise<void> {
  await page.locator('ion-tab-bar').getByText(label(locale, 'tabs.notes'), { exact: true }).click();
  await page.waitForURL(/\/tabs\/notes/);
  await expect(
    page.getByRole('heading', { name: exact(label(locale, 'notebook.title')) }),
  ).toBeVisible();
}

/** "+" then the type chooser. */
async function startNote(
  page: Page,
  locale: Locale,
  type: 'note' | 'checklist' | 'delivery' | 'shopping',
): Promise<void> {
  await page.getByRole('button', { name: exact(label(locale, 'notebook.add')) }).click();
  await page
    .getByRole('button', { name: startsWith(label(locale, `notebook.types.${type}`)) })
    .click();
  await page.waitForURL(/\/notebook\/new/);
}

const saveButton = (page: Page, locale: Locale) =>
  page.getByRole('button', { name: exact(label(locale, 'notebook.editor.save')) }).last();

const card = (page: Page, locale: Locale, title: string) =>
  page.getByRole('button', {
    name: new RegExp(`${escape(label(locale, 'notebook.card.open'))}: ${escape(title)}`, 'u'),
  });

const noteIdFromUrl = (page: Page): string =>
  /\/notebook\/([0-9a-f-]{36})/u.exec(page.url())?.[1] ?? '';

async function signOutThroughUi(page: Page, locale: Locale): Promise<void> {
  await spaGoto(page, '/settings');
  await page.getByText(label(locale, 'profile.settings.signOut'), { exact: true }).click();
  await page.waitForURL(/\/auth\/login/, { timeout: 15_000 });
}

test('notebook: the 18-step acceptance workflow, persistence and privacy', async ({
  page,
}, testInfo) => {
  const locale = localeOf(testInfo);
  clearLocalRateLimits();
  const reader: TestReader = newReader(`notebook-${locale}`);
  const stranger: TestReader = newReader(`notebook-other-${locale}`);
  const tokens: string[] = [];
  const unique = Date.now().toString(36);
  const deliveryTitle = `Delivery ${unique}`;
  const deliveryRenamed = `Delivery ${unique} (confirmed)`;
  const shoppingTitle = `Market ${unique}`;
  const customer = `Customer ${unique}`;
  const due = isoDate(5);

  try {
    // ── 0. is the notebook there? ───────────────────────────────────────────
    const account = await registerReader(reader, locale);
    tokens.push(account.tokens.accessToken);
    const status = await notebookSummaryStatus(account.tokens.accessToken);
    test.skip(
      status === 404,
      `The ${currentTarget()} Worker has no notebook endpoints yet: GET /api/v1/me/notebook/summary answers 404 ` +
        '(Track B implements them, see docs/integration/NOTEBOOK.md). Run this spec again once they are deployed.',
    );
    expect(status, 'GET /me/notebook/summary answers 200 for a signed-in reader').toBe(200);
    expect((await notebookSummary(account.tokens.accessToken)).active).toBe(0);

    // ── 1. sign in ──────────────────────────────────────────────────────────
    await seedPreferences(page, locale);
    await signInThroughUi(page, reader);
    await expectDirection(page, locale);

    // ── 2. open the Notes tab (five tabs, the notebook between Library and Profile) ──
    await expect(page.locator('ion-tab-button')).toHaveCount(5);
    await openNotesTab(page, locale);
    await expect(page.getByText(label(locale, 'notebook.empty.title'))).toBeVisible();
    await expectNoHorizontalOverflow(page, 'notebook (empty)');
    await shot(page, testInfo, 'notebook-01-empty');

    // ── 3. create a delivery note with a due date and a reminder ────────────
    await startNote(page, locale, 'delivery');
    await page
      .getByLabel(label(locale, 'notebook.editor.titleLabel'), { exact: true })
      .fill(deliveryTitle);
    await page
      .getByLabel(label(locale, 'notebook.editor.customerLabel'), { exact: true })
      .fill(customer);
    await page.getByLabel(label(locale, 'notebook.editor.dueLabel'), { exact: true }).fill(due);
    await page.getByText(label(locale, 'notebook.editor.reminderToggle'), { exact: true }).click();
    await expect(page.getByText(label(locale, 'notebook.editor.reminderHint'))).toBeVisible();
    await expectNoHorizontalOverflow(page, 'notebook editor (delivery)');
    await shot(page, testInfo, 'notebook-02-editor-delivery');
    await saveButton(page, locale).click();
    await page.waitForURL(/\/notebook\/[0-9a-f-]{36}$/u, { timeout: 30_000 });
    await expect(page.getByRole('heading', { name: deliveryTitle })).toBeVisible();
    const deliveryId = noteIdFromUrl(page);
    const delivery = await getNotebookNote(account.tokens.accessToken, deliveryId);
    expect(delivery).toMatchObject({
      type: 'delivery',
      title: deliveryTitle,
      customerName: customer,
      dueDate: due,
    });
    expect(delivery.reminder).not.toBeNull();
    await shot(page, testInfo, 'notebook-03-delivery-details');

    // ── 4. create a shopping checklist ──────────────────────────────────────
    await spaGoto(page, '/tabs/notes');
    await startNote(page, locale, 'shopping');
    await page
      .getByLabel(label(locale, 'notebook.editor.titleLabel'), { exact: true })
      .fill(shoppingTitle);
    for (const [index, [text, quantity]] of [
      ['Cotton yarn', '3 skeins'],
      ['Safety eyes', '8 mm'],
    ].entries()) {
      await page
        .getByRole('button', { name: exact(label(locale, 'notebook.editor.items.add')) })
        .click();
      await page
        .getByRole('textbox', {
          name: label(locale, 'notebook.editor.items.placeholder'),
          exact: true,
        })
        .nth(index)
        .fill(text ?? '');
      await page
        .getByRole('textbox', {
          name: label(locale, 'notebook.editor.items.quantity'),
          exact: true,
        })
        .nth(index)
        .fill(quantity ?? '');
    }
    await saveButton(page, locale).click();
    await page.waitForURL(/\/notebook\/[0-9a-f-]{36}$/u, { timeout: 30_000 });
    const shoppingId = noteIdFromUrl(page);
    await expect(page.getByRole('checkbox')).toHaveCount(2);
    await shot(page, testInfo, 'notebook-04-shopping-details');

    // ── 5. complete one item (optimistic, then the server has it) ───────────
    const first = page.getByRole('checkbox', { name: /Cotton yarn/u });
    await expect(first).toHaveAttribute('aria-checked', 'false');
    await first.click();
    await expect(first).toHaveAttribute('aria-checked', 'true');
    await expect
      .poll(
        async () =>
          (await getNotebookNote(account.tokens.accessToken, shoppingId)).items.filter(
            (i) => i.done,
          ).length,
        {
          timeout: 20_000,
          message: 'the ticked item reached the server',
        },
      )
      .toBe(1);

    // ── 6. pin a note ───────────────────────────────────────────────────────
    await page.getByRole('button', { name: exact(label(locale, 'notebook.detail.pin')) }).click();
    await expect(
      page.getByRole('button', { name: exact(label(locale, 'notebook.detail.unpin')) }),
    ).toBeVisible();
    await expect
      .poll(async () => (await getNotebookNote(account.tokens.accessToken, shoppingId)).pinned, {
        timeout: 20_000,
      })
      .toBe(true);
    await spaGoto(page, '/tabs/notes');
    await expect(
      page.getByRole('heading', { name: exact(label(locale, 'notebook.sections.pinned')) }),
    ).toBeVisible();
    await expect(card(page, locale, shoppingTitle)).toBeVisible();
    await expect(card(page, locale, deliveryTitle)).toBeVisible();
    await expectNoHorizontalOverflow(page, 'notebook (overview)');
    await shot(page, testInfo, 'notebook-05-overview');

    // ── 7. search (server side, debounced) ──────────────────────────────────
    const search = page.locator('form[role="search"] input');
    await search.fill(customer);
    await expect(card(page, locale, deliveryTitle)).toBeVisible();
    await expect(card(page, locale, shoppingTitle)).toBeHidden();
    await search.fill('');
    await expect(card(page, locale, shoppingTitle)).toBeVisible();

    // ── 8. edit ─────────────────────────────────────────────────────────────
    await card(page, locale, deliveryTitle).click();
    await page.getByRole('button', { name: exact(label(locale, 'notebook.detail.edit')) }).click();
    await page
      .getByLabel(label(locale, 'notebook.editor.titleLabel'), { exact: true })
      .fill(deliveryRenamed);
    await saveButton(page, locale).click();
    await expect(page.getByRole('heading', { name: deliveryRenamed })).toBeVisible({
      timeout: 30_000,
    });
    await expect
      .poll(async () => (await getNotebookNote(account.tokens.accessToken, deliveryId)).title, {
        timeout: 20_000,
      })
      .toBe(deliveryRenamed);

    // ── 9. restart the app: reload loses the memory-only tokens ─────────────
    await page.reload();
    await settle(page);
    await page.goto('/auth/login');
    await signInThroughUi(page, reader);

    // ── 10. everything is still there, from the server ──────────────────────
    await openNotesTab(page, locale);
    await expect(card(page, locale, deliveryRenamed)).toBeVisible({ timeout: 20_000 });
    await expect(card(page, locale, shoppingTitle)).toBeVisible();
    await expect(page.getByTestId('due-chip').first()).toBeVisible();
    const persisted = await listNotebook(account.tokens.accessToken);
    expect(persisted.map((n) => n.id).sort()).toEqual([deliveryId, shoppingId].sort());
    await shot(page, testInfo, 'notebook-06-after-restart');

    // ── 11. sign out and in again ───────────────────────────────────────────
    await signOutThroughUi(page, locale);
    await signInThroughUi(page, reader);
    await openNotesTab(page, locale);
    await expect(card(page, locale, shoppingTitle)).toBeVisible({ timeout: 20_000 });

    // ── 12. a second reader sees none of it (UI and API) ────────────────────
    await signOutThroughUi(page, locale);
    const other = await registerReader(stranger, locale);
    tokens.push(other.tokens.accessToken);
    // local only: the Arabic and English runs share one IP, and login is limited per IP (a no-op on staging)
    clearLocalRateLimits();
    await signInThroughUi(page, stranger);
    await openNotesTab(page, locale);
    await expect(page.getByText(label(locale, 'notebook.empty.title'))).toBeVisible({
      timeout: 20_000,
    });
    await expect(card(page, locale, shoppingTitle)).toBeHidden();
    await expect(card(page, locale, deliveryRenamed)).toBeHidden();
    await shot(page, testInfo, 'notebook-07-second-reader');

    const strangerToken = other.tokens.accessToken;
    expect(await listNotebook(strangerToken)).toHaveLength(0);
    expect(await listNotebook(strangerToken, `q=${encodeURIComponent(customer)}`)).toHaveLength(0);
    expect(await notebookSummary(strangerToken)).toMatchObject({
      active: 0,
      archived: 0,
      pinned: 0,
      completed: 0,
    });
    for (const id of [deliveryId, shoppingId]) {
      expect(await notebookStatus(strangerToken, 'GET', `/${id}`), 'get').toBe(404);
      expect(
        await notebookStatus(strangerToken, 'PATCH', `/${id}`, {
          title: 'overwritten by a stranger',
          expectedUpdatedAt: new Date().toISOString(),
        }),
        'patch',
      ).toBe(404);
      expect(await notebookStatus(strangerToken, 'POST', `/${id}/archive`), 'archive').toBe(404);
      expect(await notebookStatus(strangerToken, 'POST', `/${id}/restore`), 'restore').toBe(404);
      expect(await notebookStatus(strangerToken, 'DELETE', `/${id}`), 'delete').toBe(404);
    }
    // nothing of the first reader's notes changed
    const untouched = await getNotebookNote(account.tokens.accessToken, deliveryId);
    expect(untouched.title).toBe(deliveryRenamed);
    // an id of someone else's note cannot be claimed by creating it
    const claim = await createNotebookNoteViaApi(strangerToken, { title: 'My own note' });
    expect(claim.id).not.toBe(deliveryId);

    // ── 13. back to the first reader: archive a note ────────────────────────
    await signOutThroughUi(page, locale);
    await signInThroughUi(page, reader);
    await openNotesTab(page, locale);
    await card(page, locale, shoppingTitle).click();
    await page
      .getByRole('button', { name: exact(label(locale, 'notebook.detail.archive')) })
      .click();
    await page.waitForURL(/\/tabs\/notes/);

    // ── 14. it is in the archive, not in the active list ────────────────────
    await expect(card(page, locale, shoppingTitle)).toBeHidden({ timeout: 20_000 });
    await page.getByText(label(locale, 'notebook.views.archived'), { exact: true }).click();
    await expect(card(page, locale, shoppingTitle)).toBeVisible({ timeout: 20_000 });
    await shot(page, testInfo, 'notebook-08-archived');
    expect(
      (await getNotebookNote(account.tokens.accessToken, shoppingId)).archivedAt,
    ).not.toBeNull();

    // ── 15. restore it ──────────────────────────────────────────────────────
    await card(page, locale, shoppingTitle).click();
    await page
      .getByRole('button', { name: exact(label(locale, 'notebook.detail.restore')) })
      .click();
    await expect
      .poll(
        async () => (await getNotebookNote(account.tokens.accessToken, shoppingId)).archivedAt,
        { timeout: 20_000 },
      )
      .toBeNull();

    // ── 16. delete a note, with the confirmation ────────────────────────────
    await spaGoto(page, '/tabs/notes');
    // the list keeps the "Archived" view the reader chose in step 14, so go back to the active notes
    await page.getByText(label(locale, 'notebook.views.active'), { exact: true }).click();
    await card(page, locale, deliveryRenamed).click();
    await page
      .getByRole('button', { name: exact(label(locale, 'notebook.detail.delete')) })
      .click();
    const dialog = page.getByRole('alertdialog');
    await expect(dialog).toContainText(label(locale, 'notebook.detail.deleteTitle'));
    await shot(page, testInfo, 'notebook-09-delete-confirmation');
    await dialog
      .getByRole('button', { name: exact(label(locale, 'notebook.detail.deleteConfirm')) })
      .click();
    await page.waitForURL(/\/tabs\/notes/);

    // ── 17. it is gone for good ─────────────────────────────────────────────
    expect(await notebookStatus(account.tokens.accessToken, 'GET', `/${deliveryId}`)).toBe(404);
    await expect(card(page, locale, deliveryRenamed)).toBeHidden({ timeout: 20_000 });
    expect((await notebookSummary(account.tokens.accessToken)).active).toBe(1);

    // ── 18. deleting the account removes the reader's notebook ──────────────
    const finalSession = await loginReader(reader);
    expect(await notebookStatus(finalSession.tokens.accessToken, 'GET', `/${shoppingId}`)).toBe(
      200,
    );
    await deleteReader(finalSession.tokens.accessToken);
    // the account is gone: it cannot sign in and its token no longer reads anything
    await expect(loginReader(reader)).rejects.toThrow();
    expect(await notebookStatus(finalSession.tokens.accessToken, 'GET', `/${shoppingId}`)).toBe(
      401,
    );
    // and the second reader still cannot reach the note, nor does the note come back for anybody
    expect(await notebookStatus(strangerToken, 'GET', `/${shoppingId}`)).toBe(404);
    expect(await listNotebook(strangerToken)).toHaveLength(1);
  } finally {
    // clean up real records: deleting an account removes every private row
    for (const token of tokens) await deleteReader(token).catch(() => undefined);
  }
});
