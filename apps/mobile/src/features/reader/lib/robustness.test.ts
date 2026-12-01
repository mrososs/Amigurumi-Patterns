import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  article,
  blockId,
  createAnchor,
  heading,
  paragraph,
  text,
  type Anchor,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { Highlight, StickyNote } from '@amigurumi/contracts';
import { ApiClientError } from '@amigurumi/api-client';
import { ArticleRenderer } from '@amigurumi/article-renderer';
import { mount } from '@vue/test-utils';
import { resolveAnnotations } from './annotations.ts';
import { foldWithMap, hitsFor, normalizeQuery, searchArticle, snippetFor } from './search.ts';
import { positionAt, rangeFor, showSearchMatches } from './searchHighlight.ts';
import { createWriteQueue } from './writeQueue.ts';
import { errorKey, isGone, isRetryableWrite, writeErrorKey } from './writeErrors.ts';

/** The mounted article's root element (the wrapper of a render-function component is typed `any`). */
const rootOf = (wrapper: { element: unknown }): HTMLElement => wrapper.element as HTMLElement;

const PATTERN_ID = '0197a1f0-0000-7000-8000-0000000007d1';
const NOW = '2026-12-01T10:00:00.000Z';

function anchorOf(doc: ArticleDocument, slug: string, from: number, to: number): Anchor {
  const found = createAnchor(doc, blockId(slug), from, to);
  if (!found) throw new Error('anchor');
  return found;
}
let counter = 0;
const note = (anchor: Anchor, body = 'my note'): StickyNote => ({
  id: `0197a1f0-1111-7000-8000-${String(++counter).padStart(12, '0')}`,
  patternId: PATTERN_ID,
  anchor,
  body,
  color: 'yellow',
  createdAt: NOW,
  updatedAt: NOW,
});
const highlight = (anchor: Anchor): Highlight => ({
  id: `0197a1f0-2222-7000-8000-${String(++counter).padStart(12, '0')}`,
  patternId: PATTERN_ID,
  anchor,
  color: 'green',
  createdAt: NOW,
});

describe('annotations against an article that changed (every load)', () => {
  const v1 = article(
    [
      heading('intro', 2, 'Materials'),
      paragraph(
        'eyes',
        'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
      ),
      paragraph('stuff', 'Stuff the head firmly before closing the last round.'),
      paragraph('twice', 'Fasten off. Fasten off and weave in the ends. Then block the piece.'),
    ],
    1,
  );

  it('exact on the same revision, nothing outdated', () => {
    const n = note(anchorOf(v1, 'eyes', 6, 21));
    const { entries, rendered } = resolveAnnotations(v1, [], [n]);
    expect(entries[0]).toMatchObject({ status: 'exact', outdated: false });
    expect(rendered).toHaveLength(1);
  });

  it('text inserted BEFORE the quote: relocated to the new offsets, flagged outdated', () => {
    const n = note(anchorOf(v1, 'eyes', 6, 21)); // "the safety eyes"
    const v2 = article(
      [
        heading('intro', 2, 'Materials'),
        paragraph(
          'eyes',
          'Important: place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
        ),
        paragraph('stuff', 'Stuff the head firmly before closing the last round.'),
        paragraph('twice', 'Fasten off. Fasten off and weave in the ends. Then block the piece.'),
      ],
      2,
    );
    const { entries, rendered } = resolveAnnotations(v2, [], [n]);
    expect(entries[0]).toMatchObject({ status: 'relocated', outdated: true });
    expect(rendered[0]?.start).toBe(17);
    expect(rendered[0]?.end).toBe(32);
  });

  it('a block that moved (new id, same text) is found again in its new block', () => {
    const n = note(anchorOf(v1, 'stuff', 0, 24)); // "Stuff the head firmly be"? use a long quote
    const moved = article(
      [
        heading('intro', 2, 'Materials'),
        paragraph('stuffmoved', 'Stuff the head firmly before closing the last round.'),
        paragraph(
          'eyes',
          'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
        ),
        paragraph('twice', 'Fasten off. Fasten off and weave in the ends. Then block the piece.'),
      ],
      3,
    );
    const { entries } = resolveAnnotations(moved, [], [n]);
    expect(entries[0]?.status).toBe('relocated');
    expect(entries[0]?.location?.blockId).toBe(blockId('stuffmoved'));
  });

  it('deleted text: orphaned, never drawn, quote kept, can be listed and deleted', () => {
    const doomed = note(anchorOf(v1, 'stuff', 0, 36), 'remember');
    const kept = highlight(anchorOf(v1, 'eyes', 6, 21));
    const v2 = article(
      [
        heading('intro', 2, 'Materials'),
        paragraph(
          'eyes',
          'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
        ),
        paragraph('twice', 'Fasten off. Fasten off and weave in the ends. Then block the piece.'),
      ],
      2,
    );
    const { entries, rendered } = resolveAnnotations(v2, [kept], [doomed]);
    const orphan = entries.find((e) => e.id === doomed.id);
    expect(orphan).toMatchObject({ status: 'orphaned', location: null, outdated: true });
    expect(orphan?.anchor.quote).toBe('Stuff the head firmly before closing');
    expect(rendered.map((r) => r.id)).toEqual([kept.id]);
    expect(entries.at(-1)?.id).toBe(doomed.id); // orphans last
  });

  it('a repeated phrase is AMBIGUOUS and is never attached to a guess', () => {
    // "Fasten off" occurs twice in the same block: with the original offsets gone, context cannot choose.
    const n = note(anchorOf(v1, 'twice', 0, 10));
    const v2 = article(
      [
        paragraph(
          'eyes',
          'Place the safety eyes between rounds 11 and 12, leaving 4 stitches between them.',
        ),
        paragraph('twice', 'Weave in the ends. Fasten off. Fasten off. Block the piece.'),
      ],
      2,
    );
    const { entries, rendered } = resolveAnnotations(v2, [], [n]);
    expect(entries[0]?.status).toBe('orphaned');
    expect(rendered).toEqual([]);
  });

  it('every load compares the revision: an annotation made on the current revision is not outdated', () => {
    const v5 = article([paragraph('eyes', 'Place the safety eyes between rounds 11 and 12.')], 5);
    const n = note(anchorOf(v5, 'eyes', 6, 21));
    expect(resolveAnnotations(v5, [], [n]).entries[0]?.outdated).toBe(false);
    const v6 = article([paragraph('eyes', 'Place the safety eyes between rounds 11 and 12.')], 6);
    expect(resolveAnnotations(v6, [], [n]).entries[0]).toMatchObject({
      status: 'exact',
      outdated: true,
    });
  });

  it('without a readable article (unpublished pattern) nothing is placed but nothing is lost', () => {
    const n = note(anchorOf(v1, 'eyes', 6, 21));
    const { entries, rendered } = resolveAnnotations(
      null,
      [highlight(anchorOf(v1, 'eyes', 0, 5))],
      [n],
    );
    expect(entries.map((e) => e.status)).toEqual(['unavailable', 'unavailable']);
    expect(entries.every((e) => e.anchor.quote.length > 0)).toBe(true);
    expect(rendered).toEqual([]);
  });
});

describe('article search normaliser', () => {
  it('ignores Arabic diacritics and tatweel', () => {
    expect(foldWithMap('مُحَمَّد').text).toBe('محمد');
    expect(foldWithMap('كــتاب').text).toBe('كتاب');
  });

  it('treats alef forms and yeh forms as one letter', () => {
    expect(normalizeQuery('أحمد إبراهيم آمن')).toBe(normalizeQuery('احمد ابراهيم امن'));
    expect(normalizeQuery('على')).toBe(normalizeQuery('علي'));
    expect(normalizeQuery('ٱلكتاب')).toBe('الكتاب');
  });

  it('reads Arabic-Indic digits as digits', () => {
    expect(normalizeQuery('الدورة ١٢')).toBe('الدوره 12'.replace('ه', 'ة'));
  });

  it('ignores case, accents and runs of spaces in Latin text', () => {
    expect(normalizeQuery('  Crème   BRÛLÉE ')).toBe('creme brulee');
  });

  it('keeps a map back to the original offsets', () => {
    const f = foldWithMap('أَبْجَد');
    expect(f.text).toBe('ابجد');
    expect(f.starts).toEqual([0, 2, 4, 6]);
    expect(f.ends).toEqual([1, 3, 5, 7]);
  });
});

describe('article search', () => {
  const doc = article(
    [
      heading('mat', 2, 'Materials and tools'),
      paragraph('a', 'Use a 2.5 mm crochet hook. Hook size matters for tension.'),
      paragraph('b', [
        text('Choose '),
        text('COTTON', ['bold']),
        text(' yarn, soft cotton blends are fine.'),
      ]),
      paragraph('ar', 'ضعي العينين بين الدورة ١١ والدورة ١٢ في الوجه'),
      paragraph('ar2', 'أَدخلي الإبرة في كل غرزة'),
    ],
    1,
  );

  it('finds every occurrence, across marks, in reading order, and counts them', () => {
    const result = searchArticle(doc, 'cotton');
    expect(result.total).toBe(2);
    expect(result.blocks).toBe(1);
    expect(result.matches.map((m) => [m.start, m.end])).toEqual([
      [7, 13],
      [25, 31],
    ]);
    expect(searchArticle(doc, 'HOOK').total).toBe(2);
  });

  it('needs two characters and finds nothing otherwise', () => {
    expect(searchArticle(doc, 'h').total).toBe(0);
    expect(searchArticle(doc, '   ').total).toBe(0);
    expect(searchArticle(doc, 'zzzz').total).toBe(0);
  });

  it('searches Arabic ignoring diacritics, alef and yeh variants and digit forms', () => {
    expect(searchArticle(doc, 'ادخلي الابرة').total).toBe(1);
    expect(searchArticle(doc, 'الدوره 12').total).toBe(0); // teh marbuta is a different letter: not folded
    expect(searchArticle(doc, 'الدورة 12').total).toBe(1);
    expect(searchArticle(doc, 'الدورة ١٢').total).toBe(1);
    const diacritics = searchArticle(doc, 'أَدخلي');
    expect(diacritics.matches[0]).toMatchObject({ blockId: blockId('ar2'), start: 0 });
  });

  it('matches on the ORIGINAL offsets even when the text has diacritics', () => {
    const [match] = searchArticle(doc, 'الإبرة').matches;
    expect(match).toBeDefined();
    const block = 'أَدخلي الإبرة في كل غرزة';
    expect(block.slice(match?.start, match?.end)).toBe('الإبرة');
  });

  it('builds list rows with the text around each match', () => {
    const result = searchArticle(doc, 'hook');
    const hits = hitsFor(doc, result.matches);
    expect(hits).toHaveLength(2);
    expect(hits[0]).toMatchObject({ hit: 'hook', before: 'Use a 2.5 mm crochet ' });
    const long = snippetFor(
      'x'.repeat(100) + 'NEEDLE' + 'y'.repeat(100),
      { start: 100, end: 106 },
      10,
    );
    expect(long.before.startsWith('…')).toBe(true);
    expect(long.after.endsWith('…')).toBe(true);
    expect(long.hit).toBe('NEEDLE');
  });

  describe('marking matches in the rendered article', () => {
    it('maps offsets back to DOM ranges (marks, <br> and skipped label text included)', () => {
      const wrapper = mount(ArticleRenderer, {
        props: { article: doc, locale: 'en' },
        attachTo: document.body,
      });
      const block = rootOf(wrapper).querySelector(`[data-block-id="${blockId('b')}"]`);
      if (!block) throw new Error('block');
      const range = rangeFor(block, 7, 13); // "COTTON" inside <strong>
      expect(range?.toString()).toBe('COTTON');
      expect(positionAt(block, 999)).toBeNull();
      wrapper.unmount();
    });

    it('marks matches without touching the article DOM, and removes them', () => {
      const wrapper = mount(ArticleRenderer, {
        props: { article: doc, locale: 'en' },
        attachTo: document.body,
      });
      const before = wrapper.html();
      const matches = searchArticle(doc, 'hook').matches;
      const highlights = new Map<string, unknown>();
      vi.stubGlobal('Highlight', vi.fn());
      vi.stubGlobal('CSS', {
        highlights: {
          set: (k: string, v: unknown) => highlights.set(k, v),
          delete: (k: string) => highlights.delete(k),
        },
      });
      const stop = showSearchMatches(rootOf(wrapper), matches);
      expect(highlights.has('ag-search')).toBe(true);
      expect(wrapper.html()).toBe(before);
      stop();
      expect(highlights.has('ag-search')).toBe(false);
      vi.unstubAllGlobals();
      wrapper.unmount();
    });

    it('falls back to a class on the paragraph where the browser lacks the highlight API', () => {
      const wrapper = mount(ArticleRenderer, {
        props: { article: doc, locale: 'en' },
        attachTo: document.body,
      });
      vi.stubGlobal('CSS', {});
      const stop = showSearchMatches(rootOf(wrapper), searchArticle(doc, 'hook').matches);
      expect(rootOf(wrapper).querySelectorAll('.ag-search-hit')).toHaveLength(1);
      stop();
      expect(rootOf(wrapper).querySelectorAll('.ag-search-hit')).toHaveLength(0);
      vi.unstubAllGlobals();
      wrapper.unmount();
    });
  });
});

describe('write errors', () => {
  const api = (code: ConstructorParameters<typeof ApiClientError>[0]['code'], status = 400) =>
    new ApiClientError({ code, status });

  it('retries only what a retry can fix', () => {
    for (const code of ['network', 'unavailable', 'internal_error', 'rate_limited'] as const) {
      expect(isRetryableWrite(api(code))).toBe(true);
    }
    for (const code of [
      'forbidden',
      'not_found',
      'conflict',
      'validation_failed',
      'unauthenticated',
    ] as const) {
      expect(isRetryableWrite(api(code))).toBe(false);
    }
    expect(isRetryableWrite(new TypeError('fetch failed'))).toBe(true);
  });

  it('translates every kind of refusal with the shared error text', () => {
    expect(writeErrorKey(api('network'))).toBe('reader.sync.willRetry');
    expect(writeErrorKey(api('conflict', 409))).toBe('errors.conflict');
    expect(writeErrorKey(api('forbidden', 403))).toBe('errors.forbidden');
    expect(writeErrorKey(api('not_found', 404))).toBe('errors.not_found');
    expect(writeErrorKey(api('rate_limited', 429))).toBe('errors.rate_limited');
    expect(errorKey(api('network'))).toBe('errors.network');
    expect(errorKey('weird')).toBe('errors.unknown');
    expect(isGone(api('not_found', 404))).toBe(true);
    expect(isGone(api('conflict', 409))).toBe(false);
  });
});

describe('in-memory write queue', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps a failed write, retries with back-off, and reports the count', async () => {
    const counts: number[] = [];
    const queue = createWriteQueue({ onChange: (n) => counts.push(n), baseDelayMs: 1000 });
    let online = false;
    const run = vi.fn(() =>
      online
        ? Promise.resolve()
        : Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    );
    queue.enqueue('note:1', run);
    expect(queue.size).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(run).toHaveBeenCalledTimes(1);
    expect(queue.size).toBe(1); // still offline: kept
    online = true;
    await vi.advanceTimersByTimeAsync(2000); // back-off doubled
    expect(run).toHaveBeenCalledTimes(2);
    expect(queue.size).toBe(0);
    expect(counts.at(-1)).toBe(0);
  });

  it('the latest write for a key replaces the older one', async () => {
    const queue = createWriteQueue();
    const first = vi.fn(() => Promise.resolve());
    const second = vi.fn(() => Promise.resolve());
    queue.enqueue('note:1', first);
    queue.enqueue('note:1', second);
    expect(queue.size).toBe(1);
    await queue.flush();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledTimes(1);
  });

  it('drops a write the server refuses for good, and says so', async () => {
    const dropped: string[] = [];
    const queue = createWriteQueue({ onDropped: (key) => dropped.push(key) });
    queue.enqueue('note:1', () =>
      Promise.reject(new ApiClientError({ code: 'forbidden', status: 403 })),
    );
    queue.enqueue('note:2', () => Promise.resolve());
    expect(await queue.flush()).toBe(0);
    expect(dropped).toEqual(['note:1']);
  });

  it('keeps order: stops at the first retryable failure', async () => {
    const queue = createWriteQueue();
    const order: string[] = [];
    queue.enqueue('a', () => {
      order.push('a');
      return Promise.reject(new ApiClientError({ code: 'network', status: 0 }));
    });
    queue.enqueue('b', () => {
      order.push('b');
      return Promise.resolve();
    });
    expect(await queue.flush()).toBe(2);
    expect(order).toEqual(['a']);
  });

  it('retries when the device comes back online, and clear() forgets everything (sign-out)', async () => {
    const queue = createWriteQueue();
    let fire: () => void = () => undefined;
    queue.attach({
      onOnline: (listener) => {
        fire = listener;
        return () => undefined;
      },
    });
    const run = vi.fn(() => Promise.resolve());
    queue.enqueue('note:1', run);
    fire();
    await vi.advanceTimersByTimeAsync(0);
    expect(run).toHaveBeenCalledTimes(1);

    queue.enqueue('note:2', run);
    queue.clear();
    expect(queue.size).toBe(0);
    await queue.flush();
    expect(run).toHaveBeenCalledTimes(1); // the cleared write was never sent
  });

  it('never persists note text to browser storage', async () => {
    const queue = createWriteQueue();
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    queue.enqueue('note:1', () =>
      Promise.reject(new ApiClientError({ code: 'network', status: 0 })),
    );
    await queue.flush();
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});
