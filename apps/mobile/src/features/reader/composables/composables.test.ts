import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref, shallowRef } from 'vue';
import { article, blockId, heading, paragraph } from '@amigurumi/article-schema';
import type { ReadingPreferences, ReadingProgress, User } from '@amigurumi/contracts';
import { setNativeServices, type AppLifecycle } from '../../../native/index.ts';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { createFakeApi, errorBody, withApp, type Harness } from '../testing.ts';
import { useReadingPreferencesSync } from './useReadingPreferencesSync.ts';
import { useReadingProgress } from './useReadingProgress.ts';
import { resetWriteQueueForTests, useWriteQueue } from './useWriteQueue.ts';
import type { ReaderScroll } from './useReaderScroll.ts';

const PATTERN_ID = '0197a1f0-0000-7000-8000-0000000007d1';
const NOW = '2026-11-30T12:00:00.000Z';
const user: User = {
  id: '0197a1f0-0000-7000-8000-000000000001',
  email: 'demo@amigurumi.test',
  displayName: 'Demo',
  avatarMediaId: null,
  locale: 'en',
  status: 'active',
  emailVerifiedAt: null,
  createdAt: NOW,
};

let harness: Harness<unknown> | null = null;
afterEach(() => {
  harness?.unmount();
  harness = null;
  setNativeServices(null);
  vi.useRealTimers();
  localStorage.clear();
});

describe('reading preferences sync', () => {
  const server: ReadingPreferences = {
    theme: 'dark',
    fontSize: 22,
    lineSpacing: 'relaxed',
    updatedAt: NOW,
  };

  function mountSync(signedIn: boolean) {
    const api = createFakeApi((req) => {
      if (req.operationId === 'getReadingPreferences') return { status: 200, body: server };
      if (req.operationId === 'updateReadingPreferences') {
        return { status: 200, body: { ...server, ...(req.body as object), updatedAt: NOW } };
      }
      return undefined;
    });
    const h = withApp(() => useReadingPreferencesSync({ delayMs: 20 }), api.transport);
    if (signedIn) useSessionStore(h.pinia).setUser(user);
    harness = h;
    return { h, api, preferences: usePreferencesStore(h.pinia) };
  }

  const patches = (api: ReturnType<typeof createFakeApi>) =>
    api.requests.filter((r) => r.operationId === 'updateReadingPreferences');

  it('merges the account preferences into the store without writing them back', async () => {
    const { api, preferences } = mountSync(true);
    await vi.waitFor(() => {
      expect(preferences.reading).toMatchObject({
        theme: 'dark',
        fontSize: 22,
        lineSpacing: 'relaxed',
      });
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(patches(api)).toHaveLength(0);
  });

  it('applies changes instantly and syncs them to the account after a debounce', async () => {
    const { h, api, preferences } = mountSync(true);
    await vi.waitFor(() => {
      expect(preferences.reading.fontSize).toBe(22);
    });
    preferences.setFontSize(17);
    preferences.setFontSize(18);
    expect(preferences.reading.fontSize).toBe(18); // instant, before any request
    expect(patches(api)).toHaveLength(0);
    await vi.waitFor(() => {
      expect(patches(api)).toHaveLength(1);
    });
    expect(patches(api)[0]?.body).toEqual({ theme: 'dark', fontSize: 18, lineSpacing: 'relaxed' });
    await vi.waitFor(() => {
      expect(h.result.state.value).toBe('synced');
    });
  });

  it('keeps preferences local for a guest and never calls the API', async () => {
    const { h, api, preferences } = mountSync(false);
    preferences.setTheme('sepia');
    await new Promise((r) => setTimeout(r, 80));
    expect(api.requests).toHaveLength(0);
    expect(h.result.state.value).toBe('local');
    expect(preferences.reading.theme).toBe('sepia');
  });
});

describe('reading progress', () => {
  const doc = article(
    [heading('materials', 2, 'Materials'), paragraph('rounds', 'R1: 6 sc in a magic ring')],
    4,
  );
  const savedBlock = blockId('rounds');

  function fakeScroll() {
    const calls: unknown[] = [];
    const scroll = {
      ratio: ref(0),
      topBlockId: ref<string | null>(null),
      scrollTop: ref(0),
      hasBlock: (id: string) => id === savedBlock,
      restore: vi.fn((target: unknown) => {
        calls.push(target);
        return 'block' as const;
      }),
      measure: vi.fn(),
    };
    return { scroll, calls };
  }

  function mountProgress(
    saved: ReadingProgress | null,
    options: { delayMs?: number; getFails?: boolean; putFails?: () => boolean } = {},
  ) {
    const api = createFakeApi((req) => {
      if (req.operationId === 'getProgress' && options.getFails) {
        return { status: 503, body: errorBody('unavailable') };
      }
      if (req.operationId === 'putProgress' && options.putFails?.()) return 'network';
      if (req.operationId === 'getProgress') {
        return saved ? { status: 200, body: saved } : { status: 404, body: errorBody('not_found') };
      }
      if (req.operationId === 'putProgress') {
        return {
          status: 200,
          body: {
            ...(saved ?? {}),
            patternId: PATTERN_ID,
            ...(req.body as object),
            completedAt: null,
            lastReadAt: NOW,
          },
        };
      }
      return undefined;
    });
    const { scroll, calls } = fakeScroll();
    const h = withApp(
      () =>
        useReadingProgress({
          patternId: ref(PATTERN_ID),
          article: shallowRef(doc),
          signedIn: ref(true),
          scroll: scroll as unknown as ReaderScroll,
          ready: ref(true),
          deepLinked: ref(false),
          delayMs: options.delayMs ?? 30,
        }),
      api.transport,
    );
    harness = h;
    return { h, api, scroll, calls };
  }

  const puts = (api: ReturnType<typeof createFakeApi>) =>
    api.requests.filter((r) => r.operationId === 'putProgress');
  const saved: ReadingProgress = {
    patternId: PATTERN_ID,
    scrollRatio: 0.4,
    blockId: savedBlock,
    articleRevision: 4,
    completedAt: null,
    lastReadAt: NOW,
  };

  it('restores the saved position by block id first', async () => {
    const { calls } = mountProgress(saved);
    await vi.waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]).toEqual({ kind: 'block', blockId: savedBlock });
  });

  it('falls back to the scroll ratio when the block no longer exists', async () => {
    const { calls } = mountProgress({ ...saved, blockId: 'b_deleted01' });
    await vi.waitFor(() => {
      expect(calls).toHaveLength(1);
    });
    expect(calls[0]).toEqual({ kind: 'ratio', ratio: 0.4 });
  });

  it('does not restore (and does not fail) when there is no saved progress', async () => {
    const { h, calls } = mountProgress(null);
    await vi.waitFor(() => {
      expect(h.result.restored.value).toBe(true);
    });
    expect(calls).toHaveLength(0);
  });

  it('does not save anything before the position was restored, then saves debounced after scrolling', async () => {
    const { h, api, scroll } = mountProgress(saved);
    await vi.waitFor(() => {
      expect(h.result.restored.value).toBe(true);
    });
    await new Promise((r) => setTimeout(r, 80));
    expect(puts(api)).toHaveLength(0); // restored position is already on the server

    scroll.ratio.value = 0.6;
    scroll.topBlockId.value = savedBlock;
    await new Promise((r) => setTimeout(r, 5));
    scroll.ratio.value = 0.65;
    await vi.waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toMatchObject({
      scrollRatio: 0.65,
      blockId: savedBlock,
      articleRevision: 4,
    });
  });

  it('flushes immediately when the app goes to the background', async () => {
    let pause: () => void = () => undefined;
    const lifecycle: AppLifecycle = {
      onPause: (listener) => {
        pause = listener;
        return () => undefined;
      },
      onResume: () => () => undefined,
    };
    setNativeServices({ lifecycle });
    const { h, api, scroll } = mountProgress(saved, { delayMs: 60_000 });
    await vi.waitFor(() => {
      expect(h.result.restored.value).toBe(true);
    });
    scroll.ratio.value = 0.9;
    scroll.topBlockId.value = savedBlock;
    await new Promise((r) => setTimeout(r, 5));
    expect(puts(api)).toHaveLength(0); // the 60 s debounce has not fired
    pause();
    await vi.waitFor(() => {
      expect(puts(api)).toHaveLength(1);
    });
    expect(puts(api)[0]?.body).toMatchObject({ scrollRatio: 0.9 });
  });

  it('marks the pattern completed and can undo it', async () => {
    const { h, api, scroll } = mountProgress(saved);
    await vi.waitFor(() => {
      expect(h.result.restored.value).toBe(true);
    });
    scroll.ratio.value = 1;
    const progress = h.result;
    expect(await progress.setCompleted(true)).toEqual({ ok: true });
    expect(puts(api).at(-1)?.body).toMatchObject({ completed: true, scrollRatio: 1 });
    expect(await progress.setCompleted(false)).toEqual({ ok: true });
    expect(puts(api).at(-1)?.body).toMatchObject({ completed: false });
  });
});

describe('reading progress on a real, unreliable backend', () => {
  const doc = article(
    [heading('materials', 2, 'Materials'), paragraph('rounds', 'R1: 6 sc in a magic ring')],
    4,
  );
  const savedBlock = blockId('rounds');
  const saved: ReadingProgress = {
    patternId: PATTERN_ID,
    scrollRatio: 0.4,
    blockId: savedBlock,
    articleRevision: 4,
    completedAt: null,
    lastReadAt: NOW,
  };

  function mount(options: { getFails?: boolean; putFails?: () => boolean }) {
    const api = createFakeApi((req) => {
      if (req.operationId === 'getProgress') {
        return options.getFails
          ? { status: 503, body: errorBody('unavailable') }
          : { status: 200, body: saved };
      }
      if (req.operationId === 'putProgress') {
        if (options.putFails?.()) return 'network';
        return { status: 200, body: { ...saved, ...(req.body as object), lastReadAt: NOW } };
      }
      return undefined;
    });
    const scroll = {
      ratio: ref(0),
      topBlockId: ref<string | null>(null),
      scrollTop: ref(0),
      hasBlock: () => true,
      restore: vi.fn(() => 'block' as const),
      measure: vi.fn(),
    };
    const h = withApp(
      () =>
        useReadingProgress({
          patternId: ref(PATTERN_ID),
          article: shallowRef(doc),
          signedIn: ref(true),
          scroll: scroll as unknown as ReaderScroll,
          ready: ref(true),
          deepLinked: ref(false),
          delayMs: 20,
        }),
      api.transport,
    );
    harness = h;
    return { h, api, scroll };
  }
  const puts = (api: ReturnType<typeof createFakeApi>) =>
    api.requests.filter((r) => r.operationId === 'putProgress');

  it('does NOT save over the real place when the saved place could not be read (not a 404)', async () => {
    resetWriteQueueForTests();
    const { h, api, scroll } = mount({ getFails: true });
    await vi.waitFor(() => {
      expect(h.result.progressLoadFailed.value).toBe(true);
    });
    scroll.ratio.value = 0;
    scroll.topBlockId.value = savedBlock;
    await new Promise((r) => setTimeout(r, 80));
    expect(puts(api)).toHaveLength(0);
    expect(scroll.restore).not.toHaveBeenCalled();
    expect(h.result.restored.value).toBe(false);
  });

  it('keeps a position that could not be saved and sends it when the connection is back', async () => {
    resetWriteQueueForTests();
    let offline = false;
    const { h, api, scroll } = mount({ putFails: () => offline });
    await vi.waitFor(() => {
      expect(h.result.restored.value).toBe(true);
    });
    offline = true;
    scroll.ratio.value = 0.7;
    scroll.topBlockId.value = savedBlock;
    await vi.waitFor(() => {
      expect(useWriteQueue().pending.value).toBe(1); // visible as "1 change not saved yet"
    });
    expect(puts(api)).toHaveLength(1);
    offline = false;
    await useWriteQueue().retryNow();
    expect(useWriteQueue().pending.value).toBe(0);
    expect(puts(api)).toHaveLength(2);
    expect(puts(api)[1]?.body).toMatchObject({ scrollRatio: 0.7 });
  });
});
