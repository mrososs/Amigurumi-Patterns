import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiClientError } from '@amigurumi/api-client';
import { fetchAllPages, MAX_PAGES } from './allPages.ts';
import { createPatternLookup, type PatternBrief } from './patternLookup.ts';

const brief = (id: string): PatternBrief => ({
  id,
  title: `Pattern ${id}`,
  locale: 'en',
  cover: null,
});
const ids = (n: number) => Array.from({ length: n }, (_, i) => `id-${i + 1}`);

/** A fetch whose calls stay pending until released, so concurrency can be observed. */
function gatedFetch() {
  const waiting: { id: string; release: (v: 'ok' | Error) => void }[] = [];
  let running = 0;
  let peak = 0;
  const calls: string[] = [];
  const fetchPattern = vi.fn((id: string) => {
    calls.push(id);
    running += 1;
    peak = Math.max(peak, running);
    return new Promise<PatternBrief>((resolve, reject) => {
      waiting.push({
        id,
        release: (v) => {
          running -= 1;
          if (v === 'ok') resolve(brief(id));
          else reject(v);
        },
      });
    });
  });
  return { fetchPattern, waiting, calls, peak: () => peak };
}

describe('lazy pattern titles for My notes', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never has more than four requests in flight (no storm for a long list)', async () => {
    const g = gatedFetch();
    const lookup = createPatternLookup({ fetchPattern: g.fetchPattern });
    lookup.request(ids(12));
    await vi.advanceTimersByTimeAsync(0);
    expect(g.waiting).toHaveLength(4);
    expect(lookup.active).toBe(4);
    // finish them one by one: the next starts as a slot frees up
    while (g.waiting.length > 0) {
      g.waiting.shift()?.release('ok');
      await vi.advanceTimersByTimeAsync(0);
    }
    expect(g.peak()).toBe(4);
    expect(g.calls).toHaveLength(12);
    expect(lookup.get('id-12')).toMatchObject({ state: 'ready' });
  });

  it('asks for each id once: repeated and overlapping requests are de-duplicated', async () => {
    const g = gatedFetch();
    const lookup = createPatternLookup({ fetchPattern: g.fetchPattern });
    lookup.request(['a', 'b', 'a']);
    lookup.request(['a', 'c']);
    await vi.advanceTimersByTimeAsync(0);
    for (const w of [...g.waiting]) w.release('ok');
    await vi.advanceTimersByTimeAsync(0);
    lookup.request(['a', 'b', 'c']); // cached
    await vi.advanceTimersByTimeAsync(0);
    expect(g.calls.sort()).toEqual(['a', 'b', 'c']);
  });

  it('uses titles the library already has without a request', async () => {
    const fetchPattern = vi.fn(() => Promise.resolve(brief('never')));
    const lookup = createPatternLookup({ fetchPattern });
    lookup.seed(brief('known'));
    lookup.request(['known']);
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchPattern).not.toHaveBeenCalled();
    expect(lookup.get('known')).toMatchObject({ state: 'ready' });
  });

  it('tolerates 404: the pattern is unavailable, and that answer is cached', async () => {
    const fetchPattern = vi.fn(() =>
      Promise.reject(new ApiClientError({ code: 'not_found', status: 404 })),
    );
    const lookup = createPatternLookup({ fetchPattern });
    lookup.request(['gone']);
    await vi.advanceTimersByTimeAsync(0);
    expect(lookup.get('gone')).toEqual({ state: 'unavailable' });
    lookup.request(['gone']);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchPattern).toHaveBeenCalledTimes(1);
  });

  it('tolerates 429: backs off and tries again, then succeeds', async () => {
    let calls = 0;
    const fetchPattern = vi.fn(() => {
      calls += 1;
      return calls < 3
        ? Promise.reject(new ApiClientError({ code: 'rate_limited', status: 429 }))
        : Promise.resolve(brief('slow'));
    });
    const lookup = createPatternLookup({ fetchPattern, retryDelayMs: () => 1000 });
    lookup.request(['slow']);
    await vi.advanceTimersByTimeAsync(0);
    expect(lookup.get('slow')).toMatchObject({ state: 'failed', rateLimited: true });
    await vi.advanceTimersByTimeAsync(1000);
    expect(lookup.get('slow')).toMatchObject({ state: 'failed' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(lookup.get('slow')).toMatchObject({ state: 'ready' });
    expect(fetchPattern).toHaveBeenCalledTimes(3);
  });

  it('gives up after a few rate-limit retries and leaves a manual retry', async () => {
    const fetchPattern = vi.fn(() =>
      Promise.reject(new ApiClientError({ code: 'rate_limited', status: 429 })),
    );
    const lookup = createPatternLookup({
      fetchPattern,
      retryDelayMs: () => 500,
      maxRateLimitRetries: 2,
    });
    lookup.request(['busy']);
    await vi.advanceTimersByTimeAsync(5000);
    expect(fetchPattern).toHaveBeenCalledTimes(3); // first try + 2 retries
    expect(lookup.get('busy')).toMatchObject({ state: 'failed' });
    lookup.retry('busy');
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchPattern.mock.calls.length).toBeGreaterThan(3);
  });

  it('a network failure is not retried on its own, only by hand', async () => {
    let online = false;
    const fetchPattern = vi.fn(() =>
      online
        ? Promise.resolve(brief('x'))
        : Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    );
    const lookup = createPatternLookup({ fetchPattern });
    lookup.request(['x']);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(fetchPattern).toHaveBeenCalledTimes(1);
    expect(lookup.get('x')).toMatchObject({ state: 'failed', rateLimited: false });
    online = true;
    lookup.retry('x');
    await vi.advanceTimersByTimeAsync(0);
    expect(lookup.get('x')).toMatchObject({ state: 'ready' });
  });

  it('notifies listeners when entries change', async () => {
    const onChange = vi.fn();
    const lookup = createPatternLookup({
      fetchPattern: (id) => Promise.resolve(brief(id)),
      onChange,
    });
    lookup.request(['a']);
    await vi.advanceTimersByTimeAsync(0);
    expect(onChange).toHaveBeenCalled();
  });
});

describe('reading every page of a list', () => {
  const pages =
    (total: number, size = 100) =>
    (page: number) => {
      const start = (page - 1) * size;
      const items = Array.from({ length: Math.max(0, Math.min(size, total - start)) }, (_, i) => ({
        id: String(start + i + 1),
      }));
      return Promise.resolve({ items, hasMore: start + size < total });
    };

  it('returns all items from every page, in order', async () => {
    const all = await fetchAllPages(pages(250), (i) => i.id);
    expect(all).toHaveLength(250);
    expect(all[0]?.id).toBe('1');
    expect(all.at(-1)?.id).toBe('250');
  });

  it('de-duplicates items that move across a page boundary while paging', async () => {
    const fetchPage = (page: number) =>
      Promise.resolve(
        page === 1
          ? { items: [{ id: 'a' }, { id: 'b' }], hasMore: true }
          : { items: [{ id: 'b' }, { id: 'c' }], hasMore: false },
      );
    expect((await fetchAllPages(fetchPage, (i) => i.id)).map((i) => i.id)).toEqual(['a', 'b', 'c']);
  });

  it('stops at the page cap', async () => {
    const fetchPage = vi.fn(() => Promise.resolve({ items: [{ id: 'x' }], hasMore: true }));
    await fetchAllPages(fetchPage);
    expect(fetchPage).toHaveBeenCalledTimes(MAX_PAGES);
  });

  it('propagates a failure instead of returning a half list', async () => {
    const fetchPage = (page: number) =>
      page === 2
        ? Promise.reject(new ApiClientError({ code: 'network', status: 0 }))
        : pages(500)(page);
    await expect(fetchAllPages(fetchPage)).rejects.toBeInstanceOf(ApiClientError);
  });
});
