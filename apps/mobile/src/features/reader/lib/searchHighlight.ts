import { findBlockElement } from './position.ts';
import type { SearchMatch } from './search.ts';

/** Registry name used by the `::highlight(ag-search)` rule in reader.css. */
export const SEARCH_HIGHLIGHT = 'ag-search';

/**
 * The DOM position of a plain-text offset inside a block. This is the inverse of `offsetInBlock` in the article renderer:
 * text nodes count their length, `<br>` counts one, elements marked `data-ag-skip` count nothing.
 */
export function positionAt(block: Element, offset: number): { node: Node; offset: number } | null {
  let remaining = offset;
  let found: { node: Node; offset: number } | null = null;

  const walk = (node: Node): void => {
    if (found) return;
    if (node.nodeType === 3) {
      const length = node.textContent?.length ?? 0;
      if (remaining <= length) found = { node, offset: remaining };
      else remaining -= length;
      return;
    }
    if (node instanceof Element) {
      if (node.hasAttribute('data-ag-skip')) return;
      if (node.tagName === 'BR') {
        remaining -= 1;
        return;
      }
    }
    for (const child of Array.from(node.childNodes)) walk(child);
  };
  walk(block);
  return found;
}

export function rangeFor(block: Element, start: number, end: number): Range | null {
  const from = positionAt(block, start);
  const to = positionAt(block, end);
  if (!from || !to) return null;
  const range = block.ownerDocument.createRange();
  range.setStart(from.node, from.offset);
  range.setEnd(to.node, to.offset);
  return range;
}

export interface HighlightRegistry {
  set(name: string, highlight: unknown): void;
  delete(name: string): void;
}
export type HighlightCtor = new (...ranges: Range[]) => unknown;

/** The CSS Custom Highlight API when the WebView has it, else null (callers then fall back to a class). */
export function registry(): { highlights: HighlightRegistry; Highlight: HighlightCtor } | null {
  const css = (globalThis as { CSS?: { highlights?: HighlightRegistry } }).CSS;
  const Ctor = (globalThis as { Highlight?: HighlightCtor }).Highlight;
  return css?.highlights && Ctor ? { highlights: css.highlights, Highlight: Ctor } : null;
}

/**
 * Temporarily marks search matches in the article WITHOUT changing the article DOM, with the CSS Custom Highlight API.
 * Where the browser lacks it, the paragraphs that contain a match get the `ag-search-hit` class instead.
 * Returns the function that removes the marks.
 */
export function showSearchMatches(root: ParentNode, matches: readonly SearchMatch[]): () => void {
  const supported = registry();
  const blocks = new Set<HTMLElement>();
  const ranges: Range[] = [];

  for (const match of matches) {
    const block = findBlockElement(root, match.blockId);
    if (!block) continue;
    blocks.add(block);
    const range = rangeFor(block, match.start, match.end);
    if (range) ranges.push(range);
  }

  if (supported) {
    supported.highlights.set(SEARCH_HIGHLIGHT, new supported.Highlight(...ranges));
    return () => {
      supported.highlights.delete(SEARCH_HIGHLIGHT);
    };
  }
  for (const block of blocks) block.classList.add('ag-search-hit');
  return () => {
    for (const block of blocks) block.classList.remove('ag-search-hit');
  };
}
