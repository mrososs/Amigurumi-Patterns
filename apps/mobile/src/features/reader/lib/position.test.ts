import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyRestore,
  chooseRestoreTarget,
  computeScrollRatio,
  findCurrentHeadingId,
  findTopBlockId,
  TOP_GAP,
} from './position.ts';
import { createProgressSaver } from './progressSaver.ts';
import { parseReaderTarget, readerLocation } from './deepLink.ts';
import { readerCssVars } from './reading.ts';
import { DEFAULT_READING_SETTINGS } from '@amigurumi/design-tokens';

/** happy-dom has no layout, so each block gets an explicit rectangle. */
function layout(): { root: HTMLElement; scroller: HTMLElement } {
  const scroller = document.createElement('div');
  const root = document.createElement('div');
  scroller.append(root);
  document.body.append(scroller);
  let y = 0;
  const add = (tag: string, cls: string, id: string, height: number) => {
    const el = document.createElement(tag);
    el.className = cls;
    el.dataset.blockId = id;
    const top = y;
    el.getBoundingClientRect = () =>
      ({ top: top - scroller.scrollTop, bottom: top + height - scroller.scrollTop }) as DOMRect;
    y += height + 10;
    root.append(el);
  };
  add('h2', 'ag-heading', 'b_head0001', 40);
  add('p', 'ag-p', 'b_para0001', 100);
  add('h2', 'ag-heading', 'b_head0002', 40);
  add('p', 'ag-p', 'b_para0002', 100);
  scroller.getBoundingClientRect = () => ({ top: 0, bottom: 600 }) as DOMRect;
  Object.defineProperty(scroller, 'scrollHeight', { value: 1000, configurable: true });
  Object.defineProperty(scroller, 'clientHeight', { value: 600, configurable: true });
  return { root, scroller };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('reading position', () => {
  it('computes the scroll ratio', () => {
    expect(computeScrollRatio(0, 1000, 600)).toBe(0);
    expect(computeScrollRatio(200, 1000, 600)).toBe(0.5);
    expect(computeScrollRatio(9999, 1000, 600)).toBe(1);
    expect(computeScrollRatio(10, 300, 600)).toBe(0);
  });

  it('prefers the block id and falls back to the scroll ratio', () => {
    const present = new Set(['b_para0001']);
    const has = (id: string) => present.has(id);
    expect(chooseRestoreTarget({ blockId: 'b_para0001', scrollRatio: 0.9 }, has)).toEqual({
      kind: 'block',
      blockId: 'b_para0001',
    });
    // block deleted by an edit: use the ratio
    expect(chooseRestoreTarget({ blockId: 'b_gone0001', scrollRatio: 0.4 }, has)).toEqual({
      kind: 'ratio',
      ratio: 0.4,
    });
    expect(chooseRestoreTarget({ blockId: null, scrollRatio: 0 }, has)).toEqual({ kind: 'none' });
    expect(chooseRestoreTarget(null, has)).toEqual({ kind: 'none' });
  });

  it('restores to the saved block, then reads the same block back as the top block', () => {
    const { root, scroller } = layout();
    const done = applyRestore(root, scroller, { kind: 'block', blockId: 'b_para0002' });
    expect(done).toBe('block');
    // the block starts at y=210 (40+10, 100+10, 40+10 above it); restore leaves the standard gap above it
    expect(scroller.scrollTop).toBe(210 - TOP_GAP);
    expect(findTopBlockId(root, scroller)).toBe('b_para0002');
    expect(findCurrentHeadingId(root, scroller)).toBe('b_head0002');
  });

  it('restores by ratio when asked', () => {
    const { root, scroller } = layout();
    expect(applyRestore(root, scroller, { kind: 'ratio', ratio: 0.5 })).toBe('ratio');
    expect(scroller.scrollTop).toBe(200);
  });
});

describe('progress saver', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('debounces scroll bursts into a single save', () => {
    const save = vi.fn();
    let ratio = 0;
    const saver = createProgressSaver({
      delayMs: 1500,
      snapshot: () => ({ scrollRatio: ratio, blockId: 'b_para0001' }),
      save,
    });
    for (const r of [0.1, 0.12, 0.2, 0.3]) {
      ratio = r;
      saver.schedule();
      vi.advanceTimersByTime(400);
    }
    expect(save).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1500);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save).toHaveBeenCalledWith({ scrollRatio: 0.3, blockId: 'b_para0001' });
  });

  it('flushes immediately (app paused) and does not repeat an unchanged position', () => {
    const save = vi.fn();
    const saver = createProgressSaver({
      snapshot: () => ({ scrollRatio: 0.5, blockId: 'b_para0001' }),
      save,
    });
    saver.schedule();
    saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
    expect(saver.pending).toBe(false);
    saver.flush();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('does not save a position that was just restored from the server', () => {
    const save = vi.fn();
    const saver = createProgressSaver({
      snapshot: () => ({ scrollRatio: 0.5, blockId: 'b_para0001' }),
      save,
    });
    saver.seed({ scrollRatio: 0.5, blockId: 'b_para0001' });
    saver.flush();
    expect(save).not.toHaveBeenCalled();
  });

  it('skips saving while the snapshot is unavailable', () => {
    const save = vi.fn();
    const saver = createProgressSaver({ snapshot: () => null, save });
    saver.schedule();
    vi.advanceTimersByTime(5000);
    expect(save).not.toHaveBeenCalled();
  });
});

describe('notes to reader deep link', () => {
  it('round-trips a block target through the route query', () => {
    const location = readerLocation('0197a1f0-0000-7000-8000-0000000000a1', {
      blockId: 'b_para0001',
      start: 4,
      end: 20,
      annotationId: '0197a1f0-0000-7000-8000-0000000000b2',
    });
    expect(location).toEqual({
      path: '/pattern/0197a1f0-0000-7000-8000-0000000000a1',
      query: {
        block: 'b_para0001',
        start: '4',
        end: '20',
        annotation: '0197a1f0-0000-7000-8000-0000000000b2',
      },
    });
    const query = (location as { query: Record<string, string> }).query;
    expect(parseReaderTarget(query)).toEqual({
      blockId: 'b_para0001',
      start: 4,
      end: 20,
      annotationId: '0197a1f0-0000-7000-8000-0000000000b2',
    });
  });

  it('ignores malformed targets instead of trusting them', () => {
    expect(parseReaderTarget({ block: '"><script>' })).toBeNull();
    expect(parseReaderTarget({})).toBeNull();
    expect(parseReaderTarget({ block: 'b_para0001', start: '-3', annotation: 'x' })).toEqual({
      blockId: 'b_para0001',
      start: null,
      end: null,
      annotationId: null,
    });
    expect(readerLocation('p1')).toEqual({ path: '/pattern/p1' });
  });
});

describe('reader CSS variables', () => {
  it('sets the reading size from the settings and makes Arabic 1.5px smaller', () => {
    const settings = { ...DEFAULT_READING_SETTINGS, fontSize: 20 };
    const en = readerCssVars(settings, 'en');
    const ar = readerCssVars(settings, 'ar');
    expect(en['--ag-reading-size']).toBe('20px');
    expect(ar['--ag-reading-size']).toBe('18.5px');
    // Arabic keeps its taller line height
    expect(Number(ar['--ag-reading-lh'])).toBeGreaterThan(Number(en['--ag-reading-lh']));
  });

  it('uses the pattern language for fonts, whatever the app language is', () => {
    expect(readerCssVars(DEFAULT_READING_SETTINGS, 'ar')['--ag-font-reading']).toContain(
      'Noto Sans Arabic',
    );
    expect(readerCssVars(DEFAULT_READING_SETTINGS, 'en')['--ag-font-reading']).toContain(
      'Newsreader',
    );
  });

  it('scales line spacing', () => {
    const compact = readerCssVars({ ...DEFAULT_READING_SETTINGS, lineSpacing: 'compact' }, 'en');
    const relaxed = readerCssVars({ ...DEFAULT_READING_SETTINGS, lineSpacing: 'relaxed' }, 'en');
    expect(Number(relaxed['--ag-reading-lh'])).toBeGreaterThan(Number(compact['--ag-reading-lh']));
  });
});
