// Dashboard UI steps used by the publishing journey. Controls are found by their real labels (from the message
// catalogues) so the steps keep working when copy changes and in both languages.
import { expect, type Locator, type Page } from '@playwright/test';
import { exact, label } from './i18n';
import type { Locale } from './page';

export interface Copy {
  titleBase: string;
  summary: string;
  materials: string;
  materialsItems: string[];
  instructions: string;
  /** Three instruction rows. Each starts with a plain word so a reader can select its first characters. */
  rows: [string, string, string];
  /** First word of row 3 and its replacement (the edit that orphans a reader's note). */
  row3Word: string;
  row3Replacement: string;
  callout: string;
  tableCells: string[];
  imageAlt: string;
  imageCaption: string;
  designer: string;
  credit: string;
  /** A word from row 2 that the in-article search must find. */
  searchWord: string;
  /** The beginning of each row, used to find it in the DOM. */
  rowStarts: [string, string, string];
}

export const COPY: Record<Locale, Copy> = {
  ar: {
    titleBase: 'دمية الأرنب الصغيرة',
    summary: 'باترون تجريبي لدمية أرنب صغيرة، بخطوات واضحة وصور.',
    materials: 'المواد والأدوات',
    materialsItems: ['خيط قطني أصفر', 'سنارة كروشيه 2.5 مم', 'حشوة وعيون أمان'],
    instructions: 'التعليمات',
    rows: [
      'أولاً: اعملي 6 حشو في حلقة سحرية (6)',
      'ثانياً: زيادة في كل غرزة (12)',
      'ثالثاً: ( حشو ، تزايد ) *6 (18)',
    ],
    row3Word: 'ثالثاً',
    row3Replacement: 'أخيراً',
    callout: 'مهم: ثبتي العينين قبل إغلاق الرأس.',
    tableCells: ['الصف', 'الغرز', 'العدد', 'الأول', '6', '(6)'],
    imageAlt: 'الدمية بعد الانتهاء من الرأس',
    imageCaption: 'الرأس بعد الصف الثالث',
    designer: 'مصممة الاختبار',
    credit: 'مصدر الاختبار الاصطناعي',
    searchWord: 'زيادة',
    rowStarts: ['أولاً', 'ثانياً', 'ثالثاً'],
  },
  en: {
    titleBase: 'Little bunny doll',
    summary: 'A synthetic test pattern for a small bunny doll, with clear steps and photos.',
    materials: 'Materials and tools',
    materialsItems: ['Yellow cotton yarn', 'Crochet hook 2.5 mm', 'Fibre fill and safety eyes'],
    instructions: 'Instructions',
    rows: [
      'First round: 6 sc in a magic ring (6)',
      'Second round: inc in every stitch (12)',
      'Third round: (sc, inc) *6 (18)',
    ],
    row3Word: 'Third',
    row3Replacement: 'Final',
    callout: 'Important: fix the eyes before closing the head.',
    tableCells: ['Round', 'Stitches', 'Count', 'First', '6', '(6)'],
    imageAlt: 'The doll after finishing the head',
    imageCaption: 'The head after round three',
    designer: 'Test Designer',
    credit: 'Synthetic test source',
    searchWord: 'inc in every',
    rowStarts: ['First round', 'Second round', 'Third round'],
  },
};

export const unique = (): string =>
  `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export async function loginUi(
  page: Page,
  credentials: { email: string; password: string },
): Promise<void> {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(credentials.email);
  await page.locator('input[type="password"]').fill(credentials.password);
  await page.locator('input[type="password"]').press('Enter');
  await page.waitForURL((url) => !url.pathname.startsWith('/login'), { timeout: 30_000 });
}

export async function createCategoryUi(
  page: Page,
  locale: Locale,
  category: { nameEn: string; nameAr: string; slug: string },
): Promise<void> {
  await page.goto('/categories');
  await page
    .getByRole('button', { name: exact(label(locale, 'adminMisc.categories.newCategory')) })
    .click();
  const nameEn = page.getByLabel(label(locale, 'adminMisc.categories.form.nameEn'));
  await nameEn.fill(category.nameEn);
  await page.getByLabel(label(locale, 'adminMisc.categories.form.nameAr')).fill(category.nameAr);
  const slug = page.getByLabel(label(locale, 'adminMisc.categories.form.slug'), { exact: false });
  await slug.fill(category.slug);
  await page
    .getByRole('button', { name: exact(label(locale, 'adminMisc.categories.form.save')) })
    .click();
  const shown = locale === 'ar' ? category.nameAr : category.nameEn;
  await expect(page.getByText(shown, { exact: false }).first()).toBeVisible();
}

export async function uploadImageUi(
  page: Page,
  locale: Locale,
  image: { name: string; bytes: Buffer },
  meta: { altAr: string; altEn: string; source: string },
): Promise<void> {
  await page.goto('/media');
  await page
    .getByRole('button', { name: exact(label(locale, 'adminMedia.upload')) })
    .first()
    .click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: image.name,
    mimeType: 'image/png',
    buffer: image.bytes,
  });
  await dialog
    .getByRole('button', { name: exact(label(locale, 'adminMedia.uploadFlow.startUpload')) })
    .click();
  // step 3: describe it (the bytes have been PUT to storage by now)
  await dialog.getByLabel(label(locale, 'adminMedia.detail.altAr')).fill(meta.altAr);
  await dialog.getByLabel(label(locale, 'adminMedia.detail.altEn')).fill(meta.altEn);
  await dialog
    .getByLabel(label(locale, 'adminMedia.detail.licenceStatus'))
    .selectOption('confirmed');
  await dialog
    .getByLabel(label(locale, 'adminMedia.detail.source'), { exact: false })
    .fill(meta.source);
  await dialog
    .getByRole('button', { name: exact(label(locale, 'adminMedia.uploadFlow.finish')) })
    .click();
  await expect(dialog).toBeHidden({ timeout: 30_000 });
}

export function toolbar(page: Page, locale: Locale): Locator {
  return page.getByRole('toolbar', { name: label(locale, 'adminEditor.toolbar.label') });
}

export function editorSurface(page: Page): Locator {
  return page.locator('.ProseMirror');
}

/** Opens a toolbar menu and chooses an item. */
export async function chooseFromMenu(
  page: Page,
  locale: Locale,
  menuLabelKey: string,
  itemLabelKey: string,
): Promise<void> {
  await toolbar(page, locale)
    .getByRole('button', { name: exact(label(locale, menuLabelKey)) })
    .click();
  // items of a choice group are `menuitemradio`, plain actions `menuitem`
  await page
    .locator('[role="menu"] [role^="menuitem"]')
    .filter({ hasText: new RegExp(String.raw`^\s*` + escape(label(locale, itemLabelKey))) })
    .click();
  // the command returns focus to the editor on the next frame; a person waits for the caret before typing
  await expect(editorSurface(page)).toBeFocused();
}

function escape(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Picks a library photo in the picker dialog (cover or inline image) by file name. */
export async function pickFromLibrary(page: Page, fileName: string): Promise<void> {
  const dialog = page.getByRole('dialog').last();
  await dialog.locator('input[type="search"]').fill(fileName);
  const item = dialog.locator('.ed-picker__item', { hasText: fileName });
  await expect(item).toHaveCount(1, { timeout: 20_000 });
  await item.click();
}

export async function setMeta(
  page: Page,
  locale: Locale,
  meta: {
    title: string;
    slug: string;
    categoryName: string;
    summary: string;
    designer: string;
    designerUrl: string;
    credit: string;
    creditUrl: string;
  },
): Promise<void> {
  await page.locator('.ed-title__input').fill(meta.title);
  const side = page.locator('.ed-side');
  await side.getByLabel(label(locale, 'adminEditor.meta.slug'), { exact: false }).fill(meta.slug);
  await side
    .getByRole('group', { name: label(locale, 'adminEditor.meta.articleLanguage') })
    .getByRole('button', { name: locale === 'ar' ? 'العربية' : 'English' })
    .click();
  await side
    .getByRole('combobox', { name: new RegExp(escape(label(locale, 'adminEditor.meta.category'))) })
    .selectOption({ label: meta.categoryName });
  await side
    .getByRole('combobox', {
      name: new RegExp(escape(label(locale, 'adminEditor.meta.difficulty'))),
    })
    .selectOption({ label: label(locale, 'difficulty.easy') });
  await side.getByLabel(label(locale, 'adminEditor.credits.designer')).fill(meta.designer);
  await side.getByLabel(label(locale, 'adminEditor.credits.designerUrl')).fill(meta.designerUrl);
  await side
    .getByRole('button', { name: new RegExp(escape(label(locale, 'adminEditor.credits.add'))) })
    .click();
  await side
    .getByLabel(label(locale, 'adminEditor.credits.label', { n: 1 }), { exact: true })
    .fill(meta.credit);
  await side
    .getByLabel(label(locale, 'adminEditor.credits.url', { n: 1 }), { exact: true })
    .fill(meta.creditUrl);
  await side
    .getByLabel(label(locale, 'adminEditor.meta.summary'), { exact: false })
    .fill(meta.summary);
}

/** Types the article with real keystrokes: markdown shortcuts for headings and lists, then marks crochet terms. */
export async function typeArticle(page: Page, locale: Locale, copy: Copy): Promise<void> {
  const editor = editorSurface(page);
  await editor.click();
  await page.keyboard.type(`## ${copy.materials}`);
  await page.keyboard.press('Enter');
  await page.keyboard.type(`- ${copy.materialsItems[0] ?? ''}`);
  for (const item of copy.materialsItems.slice(1)) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(item);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter'); // an empty item leaves the list
  await page.keyboard.type(`## ${copy.instructions}`);
  await page.keyboard.press('Enter');
  await page.keyboard.type(`1. ${copy.rows[0]}`);
  for (const row of copy.rows.slice(1)) {
    await page.keyboard.press('Enter');
    await page.keyboard.type(row);
  }
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');

  // crochet terms and counts: select everything, use the helper
  await page.keyboard.press('Control+a');
  await toolbar(page, locale)
    .getByRole('button', { name: exact(label(locale, 'adminEditor.toolbar.wrapStitches')) })
    .click();
  await page.keyboard.press('Control+End');

  // callout: wrap the empty paragraph at the end, then write in it
  await chooseFromMenu(
    page,
    locale,
    'adminEditor.toolbar.callout',
    'adminEditor.callout.important',
  );
  await page.keyboard.type(copy.callout);
  await page.keyboard.press('Control+End');

  // table: header row and one data row
  await chooseFromMenu(page, locale, 'adminEditor.toolbar.table', 'adminEditor.table.insert');
  for (const [index, cell] of copy.tableCells.entries()) {
    await page.keyboard.type(cell);
    if (index < copy.tableCells.length - 1) await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Control+End');
}

export async function insertImage(
  page: Page,
  locale: Locale,
  fileName: string,
  copy: Copy,
): Promise<void> {
  await toolbar(page, locale)
    .getByRole('button', { name: exact(label(locale, 'adminEditor.toolbar.image')) })
    .click();
  await pickFromLibrary(page, fileName);
  const dialog = page.getByRole('dialog').last();
  await dialog.getByLabel(label(locale, 'adminEditor.image.alt')).fill(copy.imageAlt);
  await dialog.getByLabel(label(locale, 'adminEditor.image.caption')).fill(copy.imageCaption);
  await dialog
    .getByRole('button', { name: exact(label(locale, 'adminEditor.picker.insert')) })
    .click();
  await expect(page.locator('.ProseMirror figure.ed-image')).toHaveCount(1);
}

export async function saveDraft(page: Page, locale: Locale, key = 'adminEditor.header.save') {
  await page.getByRole('button', { name: exact(label(locale, key)) }).click();
}

export async function expectSavedToast(page: Page, locale: Locale): Promise<void> {
  await expect(page.locator('.ed-toasts')).toContainText(label(locale, 'adminEditor.toast.saved'));
}

/**
 * Selects the first `length` characters of the paragraph that starts with `start` (a real DOM selection inside the
 * editor, which ProseMirror reads) and types a replacement over it.
 */
export async function replaceStartOfParagraph(
  page: Page,
  start: string,
  length: number,
  replacement: string,
): Promise<void> {
  await selectInEditorParagraph(page, start, 0, length);
  await page.keyboard.type(replacement);
}

/** Puts the caret at the end of the editor paragraph that starts with `start` and types `text`. */
export async function appendToParagraph(page: Page, start: string, text: string): Promise<void> {
  await selectInEditorParagraph(page, start, -1, -1);
  await page.keyboard.type(text);
}

async function selectInEditorParagraph(
  page: Page,
  start: string,
  from: number,
  to: number,
): Promise<void> {
  await editorSurface(page).focus();
  const found = await page.evaluate(
    ({ start: s, from: f, to: t }) => {
      const p = Array.from(document.querySelectorAll('.ProseMirror p')).find((el) =>
        el.textContent.trim().startsWith(s),
      );
      if (!p) return false;
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT);
      const first = walker.nextNode();
      let last = first;
      for (let n = first; n; n = walker.nextNode()) last = n;
      if (!first || !last) return false;
      const range = document.createRange();
      if (f < 0) {
        range.setStart(last, last.textContent?.length ?? 0);
        range.collapse(true);
      } else {
        range.setStart(first, f);
        range.setEnd(first, t);
      }
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return true;
    },
    { start, from, to },
  );
  expect(found, `an editor paragraph starting with "${start}"`).toBe(true);
}
