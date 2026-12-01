import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AppLifecycle } from './lifecycle.ts';
import { createMemoryStorage } from './storage.ts';
import {
  TTS_MAX_RATE,
  TTS_RATE_STORAGE_KEY,
  clampRate,
  createTtsService,
  type TextToSpeech,
  type TtsBoundary,
} from './tts.ts';
import { createFakeBackend, settle, type FakeBackend } from './ttsFakes.ts';
import { BackendError, type SpeechUnit } from './ttsTypes.ts';

const units: SpeechUnit[] = [
  { id: 'b_one00001', text: 'Ch 1: 6 sc in magic ring (6)' },
  { id: 'b_blank001', text: '   ' },
  { id: 'b_two00002', text: 'R2: inc in each st around (12)' },
  { id: 'b_three003', text: 'R3: *sc, inc* x6 (18)' },
];

interface Rig {
  tts: TextToSpeech;
  fake: FakeBackend;
  boundaries: TtsBoundary[];
  storage: ReturnType<typeof createMemoryStorage>;
  /** Id of the speech that was started last (what the engine would put on its events). */
  id: () => string;
}

function rig(
  options: {
    lang?: 'ar' | 'en';
    lifecycle?: AppLifecycle;
    startTimeoutMs?: number;
    canInstallVoice?: boolean;
    storage?: ReturnType<typeof createMemoryStorage>;
  } = {},
): Rig {
  const fake = createFakeBackend(
    options.canInstallVoice === undefined ? {} : { canInstallVoice: options.canInstallVoice },
  );
  fake.check.value = { ok: true, langTag: options.lang === 'ar' ? 'ar-SA' : 'en-US' };
  const storage = options.storage ?? createMemoryStorage();
  const tts = createTtsService({
    backend: fake.backend,
    storage,
    lifecycle: options.lifecycle ?? null,
    startTimeoutMs: options.startTimeoutMs ?? 0,
  });
  const boundaries: TtsBoundary[] = [];
  tts.onBoundary((b) => boundaries.push(b));
  tts.load(units, options.lang ?? 'en');
  return { tts, fake, boundaries, storage, id: () => fake.last().id };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('queue', () => {
  it('skips blank paragraphs and starts at the first one', () => {
    const { tts } = rig();
    expect(tts.getState()).toMatchObject({
      status: 'idle',
      index: 0,
      count: 3,
      unitId: 'b_one00001',
    });
  });

  it('checks the voice for the pattern language, then speaks one paragraph at a time with the verified voice', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    tts.speak(0);
    expect(tts.getState().status).toBe('loading');
    await settle();
    expect(fake.checked).toEqual(['ar']);
    expect(fake.speaks).toHaveLength(1);
    expect(fake.last()).toMatchObject({ text: units[0]?.text, langTag: 'ar-SA', rate: 1 });
    expect(tts.getState()).toMatchObject({ status: 'playing', index: 0, langTag: 'ar-SA' });
  });

  it('checks the voice only once per language and advances by itself to the end', async () => {
    const { tts, fake, boundaries, id } = rig();
    tts.speak(0);
    await settle();
    fake.emit.start(id());
    fake.emit.done(id());
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'playing', index: 1, unitId: 'b_two00002' });
    fake.emit.start(id());
    fake.emit.done(id());
    await settle();
    expect(tts.getState().index).toBe(2);
    fake.emit.start(id());
    fake.emit.done(id());
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'finished', progress: 1 });
    expect(fake.checked).toEqual(['en']);
    expect(fake.speaks.map((s) => s.text)).toEqual([
      'Ch 1: 6 sc in magic ring (6)',
      'R2: inc in each st around (12)',
      'R3: *sc, inc* x6 (18)',
    ]);
    expect(boundaries.map((b) => b.unitId)).toEqual(['b_one00001', 'b_two00002', 'b_three003']);
    expect(fake.calls.at(-1)).toBe('stop'); // the engine is released at the end
  });

  it('passes digits through untouched (no rewriting of stitch counts)', async () => {
    const { tts, fake } = rig();
    tts.speak(2);
    await settle();
    expect(fake.last().text).toBe('R3: *sc, inc* x6 (18)');
  });

  it('ignores events of an older speech', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    const first = id();
    tts.next();
    await settle();
    fake.emit.done(first); // stale: must not advance a second time
    await settle();
    expect(fake.speaks).toHaveLength(2);
    expect(tts.getState().index).toBe(1);
  });

  it('next, previous and repeat read the right paragraph while playing', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    await settle();
    tts.next();
    await settle();
    expect(fake.last().text).toBe('R2: inc in each st around (12)');
    tts.repeat();
    await settle();
    expect(fake.speaks).toHaveLength(3);
    expect(fake.last().text).toBe('R2: inc in each st around (12)');
    tts.previous();
    await settle();
    expect(fake.last().text).toBe('Ch 1: 6 sc in magic ring (6)');
    tts.previous(); // already first: restarts it
    await settle();
    expect(fake.speaks).toHaveLength(5);
    expect(tts.getState().index).toBe(0);
    tts.seekToUnit(2);
    await settle();
    expect(tts.getState().index).toBe(2);
    tts.next(); // already last: nothing to move to
    await settle();
    expect(fake.speaks).toHaveLength(6);
  });

  it('while paused, navigation only moves the position and resume reads the new paragraph', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    await settle();
    tts.pause();
    tts.next();
    expect(tts.getState()).toMatchObject({ status: 'paused', index: 1 });
    expect(fake.speaks).toHaveLength(1);
    tts.resume();
    await settle();
    expect(fake.speaks).toHaveLength(2);
    expect(fake.last().text).toBe('R2: inc in each st around (12)');
    expect(tts.getState().status).toBe('playing');
  });

  it('play after the end starts again from the top', async () => {
    const { tts, fake, id } = rig();
    tts.speak(2);
    await settle();
    fake.emit.done(id());
    await settle();
    expect(tts.getState().status).toBe('finished');
    tts.resume();
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'playing', index: 0 });
  });

  it('does nothing without text', async () => {
    const { tts, fake } = rig();
    tts.load([{ id: 'b_blank001', text: '  ' }], 'ar');
    tts.speak(0);
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'idle', count: 0, index: -1 });
    expect(fake.speaks).toHaveLength(0);
  });
});

describe('pause and resume', () => {
  it('pause tells the engine and resume continues the same speech without speaking again', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    await settle();
    tts.pause();
    await settle();
    expect(tts.getState().status).toBe('paused');
    expect(fake.calls).toContain('pause');
    tts.resume();
    await settle();
    expect(fake.calls.at(-1)).toBe('resume');
    expect(fake.speaks).toHaveLength(1);
    expect(tts.getState().status).toBe('playing');
  });

  it('speaks the paragraph again when the engine has nothing to continue', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    await settle();
    tts.pause();
    fake.resumes.value = false;
    tts.resume();
    await settle();
    expect(fake.speaks).toHaveLength(2);
    expect(fake.last().text).toBe(units[0]?.text);
  });

  it('a pause pressed while the voice is still being checked cancels the start', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    expect(tts.getState().status).toBe('loading');
    tts.pause();
    await settle();
    expect(tts.getState().status).toBe('paused');
    expect(fake.speaks).toHaveLength(0);
    tts.resume();
    await settle();
    expect(fake.speaks).toHaveLength(1);
  });

  it('a paragraph that finishes at the moment of pausing continues with the next one', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    const first = id();
    tts.pause();
    fake.emit.done(first);
    expect(tts.getState()).toMatchObject({ status: 'paused', index: 1 });
    tts.resume();
    await settle();
    expect(fake.last().text).toBe('R2: inc in each st around (12)');
  });

  it('pauses when the engine reports an interruption (call, another app, headphones unplugged)', async () => {
    const { tts, fake } = rig();
    tts.speak(0);
    await settle();
    fake.emit.interrupted('focusLoss');
    await settle();
    expect(tts.getState().status).toBe('paused');
    expect(fake.calls).toContain('pause');
    fake.emit.interrupted('noisy'); // already paused: nothing more happens
    expect(tts.getState().status).toBe('paused');
  });
});

describe('speed', () => {
  it('is clamped to 0.5 - 2 and remembered', async () => {
    expect(clampRate(0.1)).toBe(0.5);
    expect(clampRate(9)).toBe(TTS_MAX_RATE);
    expect(clampRate(Number.NaN)).toBe(1);
    const { tts, storage, fake } = rig();
    tts.setRate(1.5);
    expect(tts.getState().rate).toBe(1.5);
    expect(storage.get(TTS_RATE_STORAGE_KEY)).toBe('1.5');
    tts.setRate(5);
    expect(tts.getState().rate).toBe(2);
    await settle();
    expect(fake.rates).toEqual([1.5, 2]);
  });

  it('is restored for the next reader session', () => {
    const storage = createMemoryStorage();
    storage.set(TTS_RATE_STORAGE_KEY, '1.25');
    expect(rig({ storage }).tts.getState().rate).toBe(1.25);
    storage.set(TTS_RATE_STORAGE_KEY, 'fast');
    expect(rig({ storage }).tts.getState().rate).toBe(1);
  });

  it('a change while playing goes to the engine (which restarts from the last word) and applies to the next paragraphs', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    tts.setRate(1.75);
    await settle();
    expect(fake.rates).toEqual([1.75]);
    expect(fake.speaks).toHaveLength(1); // the service does not speak again: the engine restarts itself
    expect(tts.getState().status).toBe('playing');
    fake.emit.done(id());
    await settle();
    expect(fake.last().rate).toBe(1.75);
  });
});

describe('highlight data', () => {
  it('reports the spoken word as offsets clamped into the paragraph, and the progress through the article', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    fake.emit.range(id(), 3, 4);
    expect(tts.getState().range).toEqual({ unitId: 'b_one00001', start: 3, end: 4 });
    fake.emit.range(id(), 20, 9999);
    expect(tts.getState().range).toEqual({
      unitId: 'b_one00001',
      start: 20,
      end: units[0]?.text.length ?? 0,
    });
    expect(tts.getState().progress).toBeCloseTo(1 / 3, 5);
    fake.emit.range('stale:id', 0, 2);
    expect(tts.getState().range?.start).toBe(20);
  });

  it('clears the word when the paragraph changes', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    fake.emit.range(id(), 3, 4);
    fake.emit.done(id());
    await settle();
    expect(tts.getState().range).toBeNull();
  });
});

describe('missing voice', () => {
  it('never speaks when the device lacks the language, and says why', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    fake.check.value = { ok: false, problem: 'missing-data' };
    tts.speak(0);
    await settle();
    expect(tts.getState()).toMatchObject({
      status: 'missing-voice',
      voiceProblem: 'missing-data',
      canInstallVoice: true,
    });
    expect(fake.speaks).toHaveLength(0);
  });

  it('distinguishes an unsupported language and a missing engine', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    fake.check.value = { ok: false, problem: 'not-supported' };
    tts.speak(0);
    await settle();
    expect(tts.getState().voiceProblem).toBe('not-supported');
    fake.check.value = { ok: false, problem: 'no-engine' };
    tts.retry();
    await settle();
    expect(tts.getState().voiceProblem).toBe('no-engine');
  });

  it('opens the voice-data installer; reports when it cannot be opened', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    fake.check.value = { ok: false, problem: 'missing-data' };
    tts.speak(0);
    await settle();
    expect(await tts.installVoice()).toBe(true);
    expect(fake.calls).toContain('install');
    expect(tts.getState().failure).toBeNull();
    fake.installs.value = false;
    expect(await tts.installVoice()).toBe(false);
    expect(tts.getState()).toMatchObject({ status: 'missing-voice', failure: 'install-failed' });
  });

  it('retry checks again and reads once the voice is there', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    fake.check.value = { ok: false, problem: 'missing-data' };
    tts.speak(0);
    await settle();
    fake.check.value = { ok: true, langTag: 'ar' };
    tts.retry();
    await settle();
    expect(fake.checked).toEqual(['ar', 'ar']);
    expect(tts.getState()).toMatchObject({ status: 'playing', langTag: 'ar', voiceProblem: null });
    expect(fake.last().langTag).toBe('ar');
  });

  it('the engine refusing the language at speak time ends in the same state, not in an error or another voice', async () => {
    const { tts, fake } = rig({ lang: 'ar' });
    fake.speakError.value = new BackendError('missing-data');
    tts.speak(0);
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'missing-voice', voiceProblem: 'missing-data' });
    fake.emit.error('whatever', 'missing-data'); // stale
    expect(tts.getState().status).toBe('missing-voice');
  });

  it('checks again when the reader comes back to the app, and makes Play ready without starting by itself', async () => {
    let onResume: () => void = () => undefined;
    const lifecycle: AppLifecycle = {
      onPause: () => () => undefined,
      onResume: (listener) => {
        onResume = listener;
        return () => undefined;
      },
    };
    const { tts, fake } = rig({ lang: 'ar', lifecycle });
    fake.check.value = { ok: false, problem: 'missing-data' };
    tts.speak(0);
    await settle();
    fake.check.value = { ok: true, langTag: 'ar-SA' };
    onResume();
    await settle();
    expect(tts.getState()).toMatchObject({
      status: 'paused',
      voiceProblem: null,
      langTag: 'ar-SA',
    });
    expect(fake.speaks).toHaveLength(0);
    tts.resume();
    await settle();
    expect(fake.last().langTag).toBe('ar-SA');
  });
});

describe('errors', () => {
  it('a failing engine ends in an error with Retry, and releases the audio', async () => {
    const { tts, fake } = rig();
    fake.speakError.value = new BackendError('engine');
    tts.speak(0);
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'error', failure: 'engine' });
    expect(fake.calls.at(-1)).toBe('stop');
    fake.speakError.value = null;
    tts.retry();
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'playing', failure: null });
  });

  it('an error event from the engine for the current paragraph stops reading and says what kind', async () => {
    const { tts, fake, id } = rig();
    tts.speak(0);
    await settle();
    fake.emit.error(id(), 'network');
    expect(tts.getState()).toMatchObject({ status: 'error', failure: 'network' });
    tts.resume(); // Play on an error is Retry
    await settle();
    expect(tts.getState().status).toBe('playing');
  });

  it('an unknown rejection counts as an engine error', async () => {
    const { tts, fake } = rig();
    fake.speakError.value = new Error('boom');
    tts.speak(0);
    await settle();
    expect(tts.getState()).toMatchObject({ status: 'error', failure: 'engine' });
  });

  it('an engine that never starts is reported instead of waiting forever', async () => {
    const { tts } = rig({ startTimeoutMs: 5000 });
    tts.speak(0);
    await settle();
    vi.advanceTimersByTime(4999);
    expect(tts.getState().status).toBe('playing');
    vi.advanceTimersByTime(2);
    expect(tts.getState()).toMatchObject({ status: 'error', failure: 'timeout' });
  });

  it('does not time out once the engine has started', async () => {
    const { tts, fake, id } = rig({ startTimeoutMs: 5000 });
    tts.speak(0);
    await settle();
    fake.emit.start(id());
    vi.advanceTimersByTime(60_000);
    expect(tts.getState().status).toBe('playing');
  });

  it('a failing voice check is an error, not a hang', async () => {
    const { tts, fake } = rig();
    fake.check.value = Promise.reject(new Error('bridge down'));
    tts.speak(0);
    await settle();
    expect(tts.getState().status).toBe('error');
  });
});

describe('sleep timer, background and cleanup', () => {
  it('pauses when the timer ends, and only counts time while listening', async () => {
    const { tts } = rig();
    tts.speak(0);
    await settle();
    tts.setSleepTimer(1);
    vi.advanceTimersByTime(30_000);
    expect(tts.getState().sleepRemainingMs).toBeLessThanOrEqual(30_000);
    tts.pause();
    const left = tts.getState().sleepRemainingMs;
    vi.advanceTimersByTime(20_000);
    expect(tts.getState().sleepRemainingMs).toBe(left);
    tts.resume();
    await settle();
    vi.advanceTimersByTime(31_000);
    expect(tts.getState()).toMatchObject({ status: 'paused', sleepRemainingMs: null });
    tts.setSleepTimer(15);
    tts.setSleepTimer(null);
    expect(tts.getState().sleepRemainingMs).toBeNull();
  });

  function lifecycleRig() {
    let pause: () => void = () => undefined;
    let resume: () => void = () => undefined;
    const lifecycle: AppLifecycle = {
      onPause: (l) => {
        pause = l;
        return () => undefined;
      },
      onResume: (l) => {
        resume = l;
        return () => undefined;
      },
    };
    return {
      lifecycle,
      background: () => {
        pause();
      },
      foreground: () => {
        resume();
      },
    };
  }

  it('pauses (resumable) when the app stays in the background for long, not for a short visit', async () => {
    const life = lifecycleRig();
    const { tts } = rig({ lifecycle: life.lifecycle });
    tts.speak(0);
    await settle();
    life.background();
    vi.advanceTimersByTime(60_000);
    life.foreground();
    vi.advanceTimersByTime(600_000);
    expect(tts.getState().status).toBe('playing');
    life.background();
    vi.advanceTimersByTime(181_000);
    expect(tts.getState().status).toBe('paused');
    tts.resume();
    await settle();
    expect(tts.getState().status).toBe('playing');
  });

  it('stop returns to the start and clears the timer; load replaces the text and releases the engine', async () => {
    const { tts, fake } = rig();
    tts.speak(2);
    await settle();
    tts.setSleepTimer(15);
    tts.stop();
    expect(tts.getState()).toMatchObject({ status: 'idle', index: 0, sleepRemainingMs: null });
    expect(fake.calls.at(-1)).toBe('stop');
    tts.speak(1);
    await settle();
    tts.load([{ id: 'b_new00001', text: 'New text' }], 'en');
    expect(tts.getState()).toMatchObject({ status: 'idle', count: 1, unitId: 'b_new00001' });
    expect(fake.calls.at(-1)).toBe('stop');
  });

  it('a new language is checked again', async () => {
    const { tts, fake } = rig({ lang: 'en' });
    tts.speak(0);
    await settle();
    tts.load(units, 'ar');
    fake.check.value = { ok: true, langTag: 'ar-SA' };
    tts.speak(0);
    await settle();
    expect(fake.checked).toEqual(['en', 'ar']);
    expect(fake.last().langTag).toBe('ar-SA');
  });

  it('dispose releases everything: engine, listeners, timers', async () => {
    const life = lifecycleRig();
    const { tts, fake, id } = rig({ lifecycle: life.lifecycle, startTimeoutMs: 5000 });
    tts.speak(0);
    await settle();
    tts.setSleepTimer(15);
    const seen = vi.fn();
    tts.subscribe(seen);
    const first = id();
    tts.dispose();
    expect(fake.calls).toContain('dispose');
    expect(fake.listenerCount()).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    fake.emit.done(first);
    fake.emit.range(first, 0, 2);
    await settle();
    expect(seen).not.toHaveBeenCalled();
    expect(fake.speaks).toHaveLength(1);
    // commands after dispose are harmless
    tts.speak(0);
    await settle();
    expect(fake.speaks).toHaveLength(1);
  });
});
