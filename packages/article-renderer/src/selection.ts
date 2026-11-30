import { createAnchor, type Anchor, type ArticleDocument } from '@amigurumi/article-schema';

/** A selection inside the reader, expressed in the article's own coordinates. */
export interface SelectionInput {
  blockId: string;
  start: number;
  end: number;
}

function isElement(node: Node): node is Element {
  return node.nodeType === 1;
}

/** Closest ancestor (or self) that is a rendered text block. */
export function closestBlock(node: Node | null, root: Element): HTMLElement | null {
  let current: Node | null = node;
  while (current && current !== root) {
    if (
      isElement(current) &&
      current.hasAttribute('data-block-id') &&
      current.classList.contains('ag-p')
    ) {
      return current as HTMLElement;
    }
    if (isElement(current) && current.classList.contains('ag-heading'))
      return current as HTMLElement;
    current = current.parentNode;
  }
  return null;
}

/**
 * Plain-text offset of (`node`, `offset`) inside `block`, matching `blockText()`:
 * text nodes count their length, `<br>` counts one (`\n`), elements marked `data-ag-skip` count nothing.
 */
export function offsetInBlock(block: Element, node: Node, offset: number): number {
  let total = 0;
  let found = false;

  const walk = (current: Node): void => {
    if (found) return;
    if (current === node) {
      if (current.nodeType === 3) {
        total += offset;
      } else {
        for (let i = 0; i < offset; i += 1) {
          const child = current.childNodes[i];
          if (child) total += lengthOf(child);
        }
      }
      found = true;
      return;
    }
    if (current.nodeType === 3) {
      total += current.textContent?.length ?? 0;
      return;
    }
    if (isElement(current)) {
      if (current.hasAttribute('data-ag-skip')) return;
      if (current.tagName === 'BR') {
        total += 1;
        return;
      }
    }
    for (const child of Array.from(current.childNodes)) walk(child);
  };

  const lengthOf = (current: Node): number => {
    if (current.nodeType === 3) return current.textContent?.length ?? 0;
    if (isElement(current)) {
      if (current.hasAttribute('data-ag-skip')) return 0;
      if (current.tagName === 'BR') return 1;
    }
    return Array.from(current.childNodes).reduce((sum, child) => sum + lengthOf(child), 0);
  };

  walk(block);
  return total;
}

/**
 * Converts the current DOM selection into a block id and offsets.
 * Returns `null` when the selection is empty, outside the article, or spans more than one block
 * (annotations always belong to a single paragraph or heading).
 */
export function selectionToInput(
  selection: Selection | null,
  root: Element,
): SelectionInput | null {
  if (!selection || selection.isCollapsed || selection.rangeCount === 0) return null;
  const range = selection.getRangeAt(0);
  const startBlock = closestBlock(range.startContainer, root);
  const endBlock = closestBlock(range.endContainer, root);
  if (!startBlock || startBlock !== endBlock) return null;
  const blockId = startBlock.getAttribute('data-block-id');
  if (!blockId) return null;

  const a = offsetInBlock(startBlock, range.startContainer, range.startOffset);
  const b = offsetInBlock(startBlock, range.endContainer, range.endOffset);
  const start = Math.min(a, b);
  const end = Math.max(a, b);
  return end > start ? { blockId, start, end } : null;
}

export function selectionToAnchor(
  article: ArticleDocument,
  selection: Selection | null,
  root: Element,
): Anchor | null {
  const input = selectionToInput(selection, root);
  return input ? createAnchor(article, input.blockId, input.start, input.end) : null;
}
