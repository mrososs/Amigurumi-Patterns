import type { ReadingProgress } from '@amigurumi/contracts';
import { scrollBehavior } from './reading.ts';

/** Text blocks that can be a reading position or a scroll target. */
export const TEXT_BLOCK_SELECTOR =
  'p.ag-p[data-block-id], div.ag-p[data-block-id], .ag-heading[data-block-id]';

/** Breathing room between the top of the scroll area and a block we scroll to. */
export const TOP_GAP = 16;

export function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function computeScrollRatio(
  scrollTop: number,
  scrollHeight: number,
  clientHeight: number,
): number {
  const max = scrollHeight - clientHeight;
  return max <= 0 ? 0 : clamp01(scrollTop / max);
}

function cssEscape(value: string): string {
  return value.replace(/["\\]/g, '\\$&');
}

export function findBlockElement(root: ParentNode, blockId: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[data-block-id="${cssEscape(blockId)}"]`);
}

/** The text block nearest the top of the viewport (the first one whose bottom edge is below the top gap). */
export function findTopBlockId(root: ParentNode, scroller: HTMLElement): string | null {
  const top = scroller.getBoundingClientRect().top + TOP_GAP;
  for (const el of root.querySelectorAll<HTMLElement>(TEXT_BLOCK_SELECTOR)) {
    if (el.getBoundingClientRect().bottom > top) return el.dataset.blockId ?? null;
  }
  return null;
}

/** The heading whose section the viewport is currently in (the last heading at or above the top gap). */
export function findCurrentHeadingId(root: ParentNode, scroller: HTMLElement): string | null {
  const top = scroller.getBoundingClientRect().top + TOP_GAP + 8;
  let current: string | null = null;
  for (const el of root.querySelectorAll<HTMLElement>('.ag-heading[data-block-id]')) {
    if (el.getBoundingClientRect().top <= top) current = el.dataset.blockId ?? current;
    else break;
  }
  return current;
}

export interface ScrollOptions {
  /** Animate. Falls back to an instant jump when the system asks for reduced motion. */
  smooth?: boolean;
}

/** Scrolls `scroller` so that block `blockId` sits at the top. Returns false when the block is not rendered. */
export function scrollToBlock(
  root: ParentNode,
  scroller: HTMLElement,
  blockId: string,
  options: ScrollOptions = {},
): boolean {
  const el = findBlockElement(root, blockId);
  if (!el) return false;
  const top =
    scroller.scrollTop +
    (el.getBoundingClientRect().top - scroller.getBoundingClientRect().top) -
    TOP_GAP;
  scrollToTop(scroller, Math.max(0, top), options);
  return true;
}

export function scrollToTop(scroller: HTMLElement, top: number, options: ScrollOptions = {}): void {
  if (options.smooth) scroller.scrollTo({ top, behavior: scrollBehavior() });
  else scroller.scrollTop = top;
}

export type RestoreTarget =
  { kind: 'block'; blockId: string } | { kind: 'ratio'; ratio: number } | { kind: 'none' };

/**
 * Decides how to restore a saved reading position: the block id wins (it survives font-size changes and
 * different phone sizes); the scroll ratio is only the fallback when the block no longer exists.
 */
export function chooseRestoreTarget(
  progress: Pick<ReadingProgress, 'blockId' | 'scrollRatio'> | null,
  hasBlock: (blockId: string) => boolean,
): RestoreTarget {
  if (!progress) return { kind: 'none' };
  if (progress.blockId && hasBlock(progress.blockId)) {
    return { kind: 'block', blockId: progress.blockId };
  }
  if (progress.scrollRatio > 0) return { kind: 'ratio', ratio: clamp01(progress.scrollRatio) };
  return { kind: 'none' };
}

/** Applies a restore target instantly. Returns what was done. */
export function applyRestore(
  root: ParentNode,
  scroller: HTMLElement,
  target: RestoreTarget,
): RestoreTarget['kind'] {
  if (target.kind === 'block') {
    return scrollToBlock(root, scroller, target.blockId) ? 'block' : 'none';
  }
  if (target.kind === 'ratio') {
    scrollToTop(
      scroller,
      target.ratio * Math.max(0, scroller.scrollHeight - scroller.clientHeight),
    );
    return 'ratio';
  }
  return 'none';
}
