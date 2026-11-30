import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createSimulatedTts,
  TTS_SKIP_MS,
  type BrowserSpeech,
  type SpeechUnit,
  type TextToSpeech,
  type TtsBoundary,
} from './tts.ts';
import { createWebContentProtection } from './contentProtection.ts';
import { createWebLifecycle } from './lifecycle.ts';
import { createMemorySecureSession } from './secureSession.ts';
import { createWebAds } from './ads.ts';
import { createWebPush } from './push.ts';
import { createNativeServices, setNativeServices, useNative } from './index.ts';

/** 14 characters per second at 1x, so a 28-character paragraph lasts 2 s and a 70-character one 5 s. */
const units: SpeechUnit[] = [
  { id: 'b_one00001', text: 'a'.repeat(28) },
  { id: 'b_two00002', text: 'b'.repeat(70) },
  { id: 'b_three003', text: 'c'.repeat(28) },
];

function engine(speech?: BrowserSpeech): { tts: TextToSpeech; boundaries: TtsBoundary[] } {
  const tts = createSimulatedTts({
    charactersPerSecond: 14,
    tickMs: 100,
    ...(speech ? { speech } : {}),
  });
  const boundaries: TtsBoundary[] = [];
  tts.onBoundary((b) => boundaries.push(b));
  tts.load(units, 'en');
  return { tts, boundaries };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('simulated text-to-speech', () => {
  it('is labelled simulated and silent unless a browser voice is supplied', () => {
    const { tts } = engine();
    expect(tts.kind).toBe('simulated');
    expect(tts.audible).toBe(false);
    expect(tts.getState()).toMatchObject({ status: 'idle', index: 0, count: 3, durationMs: 9000 });
  });

  it('walks the paragraphs in time and reports each boundary', () => {
    const { tts, boundaries } = engine();
    tts.speak(0);
    expect(tts.getState().status).toBe('playing');
    vi.advanceTimersByTime(2100);
    expect(tts.getState().index).toBe(1);
    vi.advanceTimersByTime(5000);
    expect(tts.getState().index).toBe(2);
    expect(boundaries.map((b) => b.unitId)).toEqual(['b_one00001', 'b_two00002', 'b_three003']);
  });

  it('finishes after the last paragraph and restarts from the top on resume', () => {
    const { tts } = engine();
    tts.speak(0);
    vi.advanceTimersByTime(10_000);
    expect(tts.getState().status).toBe('finished');
    tts.resume();
    expect(tts.getState()).toMatchObject({ status: 'playing', index: 0 });
  });

  it('pauses without losing the position and continues from it', () => {
    const { tts } = engine();
    tts.speak(0);
    vi.advanceTimersByTime(1000);
    tts.pause();
    const paused = tts.getState();
    expect(paused.status).toBe('paused');
    vi.advanceTimersByTime(5000);
    expect(tts.getState().positionMs).toBe(paused.positionMs);
    tts.resume();
    vi.advanceTimersByTime(1500);
    expect(tts.getState().index).toBe(1);
  });

  it('speeds up with the rate and keeps media time at 1x', () => {
    const { tts } = engine();
    tts.setRate(1.5);
    tts.speak(0);
    vi.advanceTimersByTime(1400); // 1.4 s at 1.5x = 2.1 s of media
    expect(tts.getState().index).toBe(1);
    expect(tts.getState().rate).toBe(1.5);
  });

  it('skips by paragraph and by 15 seconds, clamped to the article', () => {
    const { tts } = engine();
    tts.speak(0);
    tts.next();
    expect(tts.getState().index).toBe(1);
    tts.next();
    tts.next();
    expect(tts.getState().index).toBe(2);
    tts.previous();
    expect(tts.getState().index).toBe(1);
    tts.seekBy(-TTS_SKIP_MS);
    expect(tts.getState()).toMatchObject({ index: 0, positionMs: 0 });
    tts.seekBy(TTS_SKIP_MS);
    expect(tts.getState().index).toBe(2); // 15 s is past the 9 s article: clamped into the last paragraph
  });

  it('previous restarts the current paragraph once it has been playing for a while', () => {
    const { tts } = engine();
    tts.speak(1);
    vi.advanceTimersByTime(3000);
    tts.previous();
    expect(tts.getState().index).toBe(1);
    tts.previous();
    expect(tts.getState().index).toBe(0);
  });

  it('pauses when the sleep timer runs out', () => {
    const { tts } = engine();
    tts.speak(0);
    tts.setSleepTimer(1);
    expect(tts.getState().sleepRemainingMs).toBe(60_000);
    vi.advanceTimersByTime(3000);
    expect(tts.getState().sleepRemainingMs).toBeLessThan(60_000);
    tts.setSleepTimer(null);
    expect(tts.getState().sleepRemainingMs).toBeNull();
  });

  it('pauses itself at the end of a sleep timer', () => {
    const long: SpeechUnit[] = [{ id: 'b_long0001', text: 'x'.repeat(14 * 120) }];
    const tts = createSimulatedTts({ charactersPerSecond: 14, tickMs: 100 });
    tts.load(long, 'en');
    tts.speak(0);
    tts.setSleepTimer(1);
    vi.advanceTimersByTime(61_000);
    expect(tts.getState()).toMatchObject({ status: 'paused', sleepRemainingMs: null });
  });

  it('stops and returns to the start', () => {
    const { tts } = engine();
    tts.speak(2);
    tts.stop();
    expect(tts.getState()).toMatchObject({ status: 'idle', index: 0 });
  });

  it('speaks through the browser voice when one is supplied, and cancels on pause', () => {
    const speak = vi.fn();
    const cancel = vi.fn();
    const speech: BrowserSpeech = { speak, cancel };
    const { tts } = engine(speech);
    expect(tts.audible).toBe(true);
    tts.speak(0);
    expect(speak).toHaveBeenCalledWith('a'.repeat(28), { lang: 'en-US', rate: 1 });
    tts.pause();
    expect(cancel).toHaveBeenCalled();
  });

  it('ignores empty paragraphs', () => {
    const tts = createSimulatedTts();
    tts.load([{ id: 'b_blank001', text: '   ' }], 'ar');
    expect(tts.getState()).toMatchObject({ count: 0, index: -1 });
    tts.speak(0);
    expect(tts.getState().status).toBe('idle');
  });
});

describe('native service fallbacks (the real plugins are a later task tested on a device)', () => {
  it('content protection reports honestly that the web cannot block screenshots', async () => {
    const protection = createWebContentProtection();
    expect(protection.platform).toBe('web');
    expect(await protection.enable()).toEqual({ supported: false, active: false });
    expect(protection.getState()).toEqual({ supported: false, active: false });
  });

  it('lifecycle maps visibility changes to pause and resume', () => {
    const lifecycle = createWebLifecycle(document);
    const paused = vi.fn();
    const resumed = vi.fn();
    const offPause = lifecycle.onPause(paused);
    const offResume = lifecycle.onResume(resumed);
    let visibility: DocumentVisibilityState = 'hidden';
    Object.defineProperty(document, 'visibilityState', {
      get: () => visibility,
      configurable: true,
    });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(paused).toHaveBeenCalledTimes(1);
    expect(resumed).not.toHaveBeenCalled();
    visibility = 'visible';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(resumed).toHaveBeenCalledTimes(1);
    offPause();
    offResume();
    visibility = 'hidden';
    document.dispatchEvent(new Event('visibilitychange'));
    expect(paused).toHaveBeenCalledTimes(1);
  });

  it('secure session is memory only', async () => {
    const session = createMemorySecureSession();
    expect(session.persistent).toBe(false);
    await session.set('refresh', 'secret');
    expect(await session.get('refresh')).toBe('secret');
    await session.clear();
    expect(await session.get('refresh')).toBeNull();
  });

  it('push and ads are unsupported on the web and never pretend otherwise', async () => {
    const push = createWebPush();
    expect(push.supported).toBe(false);
    expect(await push.getToken()).toBeNull();
    expect(await push.requestPermission()).toBe('unsupported');
    const ads = createWebAds();
    expect(ads.supported).toBe(false);
    expect(ads.slotFor('reader-between-sections')).toBeNull();
  });

  it('the registry can be overridden for tests and later for Capacitor', () => {
    const fake = createWebContentProtection();
    setNativeServices({ contentProtection: fake });
    expect(useNative().contentProtection).toBe(fake);
    expect(useNative().push.supported).toBe(false);
    setNativeServices(null);
    expect(useNative().contentProtection).not.toBe(fake);
    expect(createNativeServices().createTts().kind).toBe('simulated');
  });
});
