/**
 * Text-to-speech service interface for the voice reader.
 *
 * REAL IMPLEMENTATION (later task, must be tested on an Android device): a Capacitor plugin wrapping Android's
 * `TextToSpeech` engine with utterance progress callbacks (`onBoundary` per paragraph), audio focus and a media
 * notification. Until then the web build ships `createSimulatedTts()` below: a TIMER-DRIVEN SIMULATION that walks the
 * paragraphs at an estimated reading speed. It is optionally audible through the browser's `speechSynthesis` when the
 * browser offers it, but it is a prototype: nothing here claims native Android text-to-speech works.
 *
 * The voice reader UI talks only to the `TextToSpeech` interface, so swapping the engine changes no UI code.
 */
export interface SpeechUnit {
  /** Stable id of the article block that is spoken (used to highlight the paragraph being read). */
  id: string;
  text: string;
}

export type TtsStatus = 'idle' | 'playing' | 'paused' | 'finished';

export interface TtsState {
  status: TtsStatus;
  /** Index of the current unit, or -1 when nothing is loaded. */
  index: number;
  count: number;
  unitId: string | null;
  /** Media time (at 1x speed) of the current position, in ms. */
  positionMs: number;
  /** Media time (at 1x speed) of the whole article, in ms. */
  durationMs: number;
  rate: number;
  /** Milliseconds until the sleep timer pauses playback, or null when no timer is set. */
  sleepRemainingMs: number | null;
}

export interface TtsBoundary {
  index: number;
  unitId: string;
}

export interface TextToSpeech {
  /** `simulated` for the web prototype, `native` for the Android engine. The UI labels simulated voices. */
  readonly kind: 'simulated' | 'native';
  /** True when sound is actually produced (browser voice or native engine); false for the silent timer. */
  readonly audible: boolean;
  getState(): TtsState;
  subscribe(listener: (state: TtsState) => void): () => void;
  /** Replace the text to read. Stops any playback. */
  load(units: readonly SpeechUnit[], lang: 'ar' | 'en'): void;
  /** Start (or restart) reading from a unit; defaults to the current unit. */
  speak(fromIndex?: number): void;
  pause(): void;
  resume(): void;
  stop(): void;
  next(): void;
  previous(): void;
  /** Move the position by a number of milliseconds of media time (e.g. ±15000). */
  seekBy(deltaMs: number): void;
  seekToUnit(index: number): void;
  setRate(rate: number): void;
  /** Pause automatically after N minutes; `null` clears the timer. */
  setSleepTimer(minutes: number | null): void;
  /** Called whenever reading moves to a new unit. Returns the unsubscribe function. */
  onBoundary(listener: (boundary: TtsBoundary) => void): () => void;
  dispose(): void;
}

/** The part of `window.speechSynthesis` the simulation uses, so tests can fake it. */
export interface BrowserSpeech {
  speak(text: string, options: { lang: string; rate: number }): void;
  cancel(): void;
}

export interface SimulatedTtsOptions {
  /** Characters spoken per second at 1x. Arabic and English are both close to this for instructions. */
  charactersPerSecond?: number;
  tickMs?: number;
  /** Optional audible output. Omit for the silent timer. */
  speech?: BrowserSpeech;
}

export const TTS_RATES = [0.75, 1, 1.25, 1.5] as const;
export const TTS_SLEEP_MINUTES = [15, 30, 60] as const;
export const TTS_SKIP_MS = 15_000;
const MIN_UNIT_MS = 900;

const INITIAL_STATE: TtsState = {
  status: 'idle',
  index: -1,
  count: 0,
  unitId: null,
  positionMs: 0,
  durationMs: 0,
  rate: 1,
  sleepRemainingMs: null,
};

export function createSimulatedTts(options: SimulatedTtsOptions = {}): TextToSpeech {
  const cps = options.charactersPerSecond ?? 14;
  const tickMs = options.tickMs ?? 200;
  const speech = options.speech;

  let units: readonly SpeechUnit[] = [];
  let durations: number[] = [];
  let starts: number[] = [];
  let lang: 'ar' | 'en' = 'en';
  let state: TtsState = { ...INITIAL_STATE };
  /** Media time elapsed inside the current unit. */
  let unitOffset = 0;
  let timer: ReturnType<typeof setInterval> | null = null;
  let lastTick = 0;
  const listeners = new Set<(s: TtsState) => void>();
  const boundaryListeners = new Set<(b: TtsBoundary) => void>();

  const unitDuration = (index: number) => durations[index] ?? 0;

  function publish(patch: Partial<TtsState>): void {
    const index = patch.index ?? state.index;
    const positionMs = (starts[index] ?? 0) + unitOffset;
    state = { ...state, ...patch, index, positionMs, unitId: units[index]?.id ?? null };
    for (const listener of [...listeners]) listener(state);
  }

  function emitBoundary(index: number): void {
    const unit = units[index];
    if (!unit) return;
    for (const listener of [...boundaryListeners]) listener({ index, unitId: unit.id });
    if (speech && state.status === 'playing') {
      speech.cancel();
      speech.speak(unit.text, { lang: lang === 'ar' ? 'ar-SA' : 'en-US', rate: state.rate });
    }
  }

  function stopTimer(): void {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }

  function startTimer(): void {
    stopTimer();
    lastTick = Date.now();
    timer = setInterval(() => {
      const now = Date.now();
      advance(now - lastTick);
      lastTick = now;
    }, tickMs);
  }

  function advance(deltaMs: number): void {
    if (state.status !== 'playing' || deltaMs <= 0) return;
    let index = state.index;
    unitOffset += deltaMs * state.rate;
    let crossed = false;
    while (unitOffset >= unitDuration(index)) {
      if (index >= units.length - 1) {
        unitOffset = unitDuration(index);
        stopTimer();
        speech?.cancel();
        publish({ status: 'finished', index });
        return;
      }
      unitOffset -= unitDuration(index);
      index += 1;
      crossed = true;
    }

    let sleep = state.sleepRemainingMs;
    let status: TtsStatus = 'playing';
    if (sleep !== null) {
      sleep -= deltaMs;
      if (sleep <= 0) {
        sleep = null;
        status = 'paused';
        stopTimer();
        speech?.cancel();
      }
    }
    publish({ index, status, sleepRemainingMs: sleep });
    if (crossed && status === 'playing') emitBoundary(index);
  }

  function goTo(index: number, offset = 0): void {
    const clamped = Math.min(Math.max(index, 0), units.length - 1);
    unitOffset = offset;
    publish({ index: clamped });
    if (state.status === 'playing') emitBoundary(clamped);
  }

  function speakFrom(fromIndex?: number): void {
    if (units.length === 0) return;
    const index = fromIndex ?? Math.max(state.index, 0);
    unitOffset = 0;
    publish({ index: Math.min(Math.max(index, 0), units.length - 1), status: 'playing' });
    startTimer();
    emitBoundary(state.index);
  }

  return {
    kind: 'simulated',
    audible: speech !== undefined,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load(next, nextLang) {
      stopTimer();
      speech?.cancel();
      units = next.filter((u) => u.text.trim().length > 0);
      lang = nextLang;
      durations = units.map((u) => Math.max(MIN_UNIT_MS, (u.text.length / cps) * 1000));
      let total = 0;
      starts = durations.map((d) => {
        const at = total;
        total += d;
        return at;
      });
      unitOffset = 0;
      state = {
        ...INITIAL_STATE,
        rate: state.rate,
        count: units.length,
        durationMs: total,
        index: units.length > 0 ? 0 : -1,
        unitId: units[0]?.id ?? null,
      };
      for (const listener of [...listeners]) listener(state);
    },
    speak: speakFrom,
    pause() {
      if (state.status !== 'playing') return;
      stopTimer();
      speech?.cancel();
      publish({ status: 'paused' });
    },
    resume() {
      if (state.status === 'finished') {
        speakFrom(0);
        return;
      }
      if (state.status !== 'paused') return;
      publish({ status: 'playing' });
      startTimer();
      emitBoundary(state.index);
    },
    stop() {
      stopTimer();
      speech?.cancel();
      unitOffset = 0;
      publish({ status: 'idle', index: units.length > 0 ? 0 : -1, sleepRemainingMs: null });
    },
    next() {
      if (units.length === 0) return;
      goTo(state.index + 1);
    },
    previous() {
      if (units.length === 0) return;
      // Within the first 2s of a paragraph go to the previous one, otherwise restart this one.
      goTo(unitOffset > 2000 ? state.index : state.index - 1);
    },
    seekBy(deltaMs) {
      if (units.length === 0) return;
      const target = Math.min(Math.max(state.positionMs + deltaMs, 0), state.durationMs - 1);
      let index = 0;
      for (let i = 0; i < starts.length; i += 1) if ((starts[i] ?? 0) <= target) index = i;
      const offset = target - (starts[index] ?? 0);
      const crossed = index !== state.index;
      unitOffset = offset;
      publish({ index });
      if (crossed && state.status === 'playing') emitBoundary(index);
    },
    seekToUnit(index) {
      if (units.length === 0) return;
      goTo(index);
    },
    setRate(rate) {
      publish({ rate });
      if (speech && state.status === 'playing') {
        const unit = units[state.index];
        if (unit) {
          speech.cancel();
          speech.speak(unit.text, { lang: lang === 'ar' ? 'ar-SA' : 'en-US', rate });
        }
      }
    },
    setSleepTimer(minutes) {
      publish({ sleepRemainingMs: minutes === null ? null : minutes * 60_000 });
    },
    onBoundary(listener) {
      boundaryListeners.add(listener);
      return () => {
        boundaryListeners.delete(listener);
      };
    },
    dispose() {
      stopTimer();
      speech?.cancel();
      listeners.clear();
      boundaryListeners.clear();
    },
  };
}

/** Browser implementation: silent timer simulation, audible through `speechSynthesis` when the browser has it. */
export function createWebTts(): TextToSpeech {
  const synth: SpeechSynthesis | undefined =
    typeof globalThis.speechSynthesis === 'undefined' ? undefined : globalThis.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return createSimulatedTts();
  return createSimulatedTts({
    speech: {
      speak(text, { lang, rate }) {
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = lang;
        utterance.rate = rate;
        synth.speak(utterance);
      },
      cancel: () => {
        synth.cancel();
      },
    },
  });
}
