import { expect, type Page } from '@playwright/test';

/**
 * Makes a REAL DOM selection inside the nth plain paragraph of the article (no existing annotation, long enough),
 * exactly what a long-press selection produces, and fires `selectionchange` so the app raises its toolbar.
 */
export async function selectInParagraph(page: Page, nth: number, length = 18): Promise<string> {
  const selected = await page.evaluate(
    ({ nth: index, length: len }) => {
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>('.ag-article .ag-p'),
      ).filter(
        (p) =>
          p.textContent.length > 40 &&
          !p.querySelector('mark.ag-annotation') &&
          p.firstChild?.nodeType === 3,
      );
      const target = candidates[index];
      const text = target?.firstChild;
      if (!target || !text) return null;
      target.scrollIntoView({ block: 'center' });
      const range = document.createRange();
      range.setStart(text, 0);
      range.setEnd(text, Math.min(len, text.textContent?.length ?? 0));
      const selection = window.getSelection();
      selection?.removeAllRanges();
      selection?.addRange(range);
      document.dispatchEvent(new Event('selectionchange'));
      return range.toString();
    },
    { nth, length },
  );
  expect(selected, 'a long enough plain paragraph to select in').toBeTruthy();
  return selected ?? '';
}

/** Scrolls the reader's own scroll container (ion-content) to a fraction of its height. */
export async function scrollReader(page: Page, fraction: number): Promise<void> {
  await page
    .locator('ion-content')
    .last()
    .evaluate((el, f) => {
      const host = el as HTMLElement & { getScrollElement?: () => Promise<HTMLElement> };
      return host.getScrollElement?.().then((inner) => {
        inner.scrollTo({ top: (inner.scrollHeight - inner.clientHeight) * f });
      });
    }, fraction);
  await page.waitForTimeout(400);
}

export async function readerScrollRatio(page: Page): Promise<number> {
  return page
    .locator('ion-content')
    .last()
    .evaluate((el) => {
      const host = el as HTMLElement & { getScrollElement?: () => Promise<HTMLElement> };
      return (
        host.getScrollElement?.().then((inner) => {
          const max = inner.scrollHeight - inner.clientHeight;
          return max > 0 ? inner.scrollTop / max : 0;
        }) ?? 0
      );
    });
}
