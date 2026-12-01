import { Capacitor } from '@capacitor/core';
import type { AppLifecycle } from './lifecycle.ts';
import { createWebStorage, type KeyValueStorage } from './storage.ts';
import {
  browserSpeechApi,
  createNativeBackend,
  createSimulationBackend,
  createWebSpeechBackend,
  type WebSpeechApi,
} from './ttsBackends.ts';
import { NATIVE_TTS_PLUGIN_NAME, NativeTts, type NativeTtsPlugin } from './ttsPlugin.ts';
import {
  BackendError,
  type SpeechUnit,
  type TextToSpeech,
  type TtsBackend,
  type TtsBackendListener,
  type TtsBoundary,
  type TtsFailure,
  type TtsLang,
  type TtsState,
  type VoiceCheck,
} from './ttsTypes.ts';

/**
 * Text-to-speech for the voice reader.
 *
 * REAL on Android: `android.speech.tts.TextToSpeech` through the `NativeTts` plugin (`apps/mobile/native/android/`).
 * That path has NOT been verified on a device (see `docs/development/NATIVE-TEXT-TO-SPEECH.md`).
 * In a browser the same service runs on the browser's `speechSynthesis` (labelled "Browser voice (preview)") or, with no
 * speech at all, on a silent timer simulation. `state.engine` says which one is speaking, and the UI must show it.
 *
 * The service owns what no engine can: the paragraph queue (one utterance per article text block), auto-advance,
 * previous / next / repeat, pause and resume, rate persistence, the sleep timer, the missing-voice and error states, and
 * pausing when the app has been in the background for long. Engines only speak one paragraph and report back.
 *
 * KNOWN LIMITATIONS: paragraphs are spoken exactly as written, in the PATTERN's language only. Numbers (stitch counts)
 * are passed through untouched; an Arabic pattern that uses Western digits is read by the Arabic voice, and how it
 * pronounces digits and abbreviations such as "sc" or "inc" depends on the installed voice.
 */
export * from './ttsTypes.ts';

export const TTS_RATES = [0.75, 1, 1.25, 1.5, 1.75, 2] as const;
export const TTS_MIN_RATE = 0.5;
export const TTS_MAX_RATE = 2;
export const TTS_SLEEP_MINUTES = [15, 30, 60] as const;
export const TTS_RATE_STORAGE_KEY = 'tts.rate';

/** A voice that stays in the background longer than this is paused (and can be resumed). */
export const TTS_BACKGROUND_PAUSE_MS = 180_000;
/** An engine that does not start speaking within this time has failed. */
export const TTS_START_TIMEOUT_MS = 15_000;

export function clampRate(rate: number): number {
  if (!Number.isFinite(rate)) return 1;
  return Math.round(Math.min(TTS_MAX_RATE, Math.max(TTS_MIN_RATE, rate)) * 100) / 100;
}

function storedRate(storage: KeyValueStorage | null): number {
  const raw = storage?.get(TTS_RATE_STORAGE_KEY);
  if (raw === null || raw === undefined) return 1;
  const value = Number(raw);
  return Number.isFinite(value) ? clampRate(value) : 1;
}

export interface TtsServiceOptions {
  backend: TtsBackend;
  /** Where the speed is remembered (non-sensitive). `null` disables persistence. Defaults to the app's web storage. */
  storage?: KeyValueStorage | null;
  /** Pauses reading when the app stays in the background longer than `backgroundPauseMs`. */
  lifecycle?: AppLifecycle | null;
  backgroundPauseMs?: number;
  /** 0 disables the start watchdog. */
  startTimeoutMs?: number;
  sleepTickMs?: number;
}

interface Utterance {
  id: string;
  index: number;
  started: boolean;
}

const noop = (): void => undefined;

/** The state machine: drives any engine through the paragraphs of an article. */
export function createTtsService(options: TtsServiceOptions): TextToSpeech {
  const backend = options.backend;
  const storage = options.storage === undefined ? createWebStorage() : options.storage;
  const backgroundPauseMs = options.backgroundPauseMs ?? TTS_BACKGROUND_PAUSE_MS;
  const startTimeoutMs = options.startTimeoutMs ?? TTS_START_TIMEOUT_MS;
  const sleepTickMs = options.sleepTickMs ?? 1000;

  let units: SpeechUnit[] = [];
  let lang: TtsLang = 'en';
  /** The verified voice for `lang`, or null when it has not been checked (or must be checked again). */
  let voiceTag: string | null = null;
  /** The paragraph currently handed to the engine. */
  let utterance: Utterance | null = null;
  let counter = 0;
  /** Bumped by every command; an async step that finds it changed has been superseded and must stop. */
  let command = 0;
  let watchdog: ReturnType<typeof setTimeout> | null = null;
  let backgroundTimer: ReturnType<typeof setTimeout> | null = null;
  let sleepInterval: ReturnType<typeof setInterval> | null = null;
  let sleepLast = 0;
  let disposed = false;

  const listeners = new Set<(state: TtsState) => void>();
  const boundaryListeners = new Set<(boundary: TtsBoundary) => void>();

  let state: TtsState = {
    status: 'idle',
    index: -1,
    count: 0,
    unitId: null,
    progress: 0,
    rate: storedRate(storage),
    sleepRemainingMs: null,
    engine: backend.engine,
    audible: backend.audible,
    lang,
    langTag: null,
    canInstallVoice: backend.canInstallVoice,
    voiceProblem: null,
    failure: null,
    range: null,
  };

  function progressOf(next: TtsState): number {
    if (next.count === 0 || next.index < 0) return 0;
    if (next.status === 'finished') return 1;
    const unit = units[next.index];
    const within =
      next.range && unit && unit.text.length > 0
        ? Math.min(1, next.range.end / unit.text.length)
        : 0;
    return Math.min(1, (next.index + within) / next.count);
  }

  function publish(patch: Partial<TtsState>): void {
    const merged = { ...state, ...patch };
    state = {
      ...merged,
      unitId: units[merged.index]?.id ?? null,
      progress: progressOf(merged),
    };
    for (const listener of [...listeners]) listener(state);
  }

  function emitBoundary(index: number): void {
    const unit = units[index];
    if (!unit) return;
    for (const listener of [...boundaryListeners]) listener({ index, unitId: unit.id });
  }

  function clearWatchdog(): void {
    if (watchdog !== null) clearTimeout(watchdog);
    watchdog = null;
  }

  function armWatchdog(id: string): void {
    clearWatchdog();
    if (startTimeoutMs <= 0) return;
    watchdog = setTimeout(() => {
      watchdog = null;
      if (utterance?.id === id && !utterance.started && state.status === 'playing') {
        fail(new BackendError('timeout'));
      }
    }, startTimeoutMs);
  }

  function release(): void {
    backend.stop().catch(noop);
  }

  /** The engine failed or the voice is missing: leave a state the UI can explain and offer Retry or Install for. */
  function fail(error: unknown): void {
    clearWatchdog();
    utterance = null;
    command += 1;
    const kind = error instanceof BackendError ? error.kind : 'engine';
    release();
    if (kind === 'missing-data' || kind === 'not-supported') {
      voiceTag = null;
      publish({
        status: 'missing-voice',
        voiceProblem: kind,
        failure: null,
        range: null,
        langTag: null,
      });
      return;
    }
    const failure: TtsFailure = kind;
    publish({ status: 'error', failure, voiceProblem: null, range: null });
  }

  function finish(): void {
    clearWatchdog();
    utterance = null;
    command += 1;
    release();
    publish({ status: 'finished', range: null });
  }

  // ---- speaking ----------------------------------------------------------------------------------------------

  async function speakUnit(index: number, mine: number): Promise<void> {
    const unit = units[index];
    if (!unit || voiceTag === null) return;
    counter += 1;
    const id = `${counter}:${unit.id}`;
    utterance = { id, index, started: false };
    armWatchdog(id);
    try {
      await backend.speak({ id, text: unit.text, langTag: voiceTag, rate: state.rate });
    } catch (error) {
      if (mine === command) fail(error);
    }
  }

  /** Verifies the voice if needed, then speaks `index`. `mine` is the command token of the caller. */
  async function start(index: number, mine: number): Promise<void> {
    if (voiceTag === null) {
      publish({ status: 'loading', index, range: null, failure: null, voiceProblem: null });
      let check: VoiceCheck;
      try {
        check = await backend.checkVoice(lang);
      } catch (error) {
        if (mine === command) fail(error);
        return;
      }
      if (mine !== command) return;
      if (!check.ok) {
        publish({
          status: 'missing-voice',
          voiceProblem: check.problem,
          index,
          range: null,
          langTag: null,
        });
        return;
      }
      voiceTag = check.langTag;
    }
    publish({
      status: 'playing',
      index,
      range: null,
      failure: null,
      voiceProblem: null,
      langTag: voiceTag,
    });
    await speakUnit(index, mine);
  }

  function play(index: number): Promise<void> {
    if (units.length === 0 || disposed) return Promise.resolve();
    command += 1;
    utterance = null;
    clearWatchdog();
    return start(Math.min(Math.max(index, 0), units.length - 1), command);
  }

  function advance(): void {
    if (state.index + 1 < units.length) void play(state.index + 1);
    else finish();
  }

  const engineListener: TtsBackendListener = {
    onStart(id) {
      if (!utterance || utterance.id !== id) return;
      clearWatchdog();
      if (!utterance.started) {
        utterance.started = true;
        emitBoundary(utterance.index);
      }
    },
    onRange(id, start, end) {
      if (!utterance || utterance.id !== id || state.status !== 'playing') return;
      const unit = units[utterance.index];
      if (!unit) return;
      const from = Math.min(Math.max(start, 0), unit.text.length);
      const to = Math.min(Math.max(end, from), unit.text.length);
      publish({ range: { unitId: unit.id, start: from, end: to } });
    },
    onDone(id) {
      if (!utterance || utterance.id !== id) return;
      clearWatchdog();
      utterance = null;
      if (state.status === 'playing') advance();
      else if (state.status === 'paused') {
        // It finished at the moment of pausing: continue from the next paragraph.
        if (state.index + 1 < units.length) publish({ index: state.index + 1, range: null });
        else publish({ status: 'finished', range: null });
      }
    },
    onError(id, kind) {
      if (!utterance || utterance.id !== id) return;
      fail(new BackendError(kind));
    },
    onInterrupted() {
      if (state.status === 'playing') pause();
    },
  };
  const stopListening = backend.listen(engineListener);

  // ---- commands ----------------------------------------------------------------------------------------------

  function pause(): void {
    if (state.status !== 'playing' && state.status !== 'loading') return;
    command += 1;
    clearWatchdog();
    publish({ status: 'paused' });
    backend.pause().catch(noop);
  }

  function resume(): void {
    if (state.status === 'finished') {
      void play(0);
      return;
    }
    if (state.status === 'error' || state.status === 'missing-voice') {
      retry();
      return;
    }
    if (state.status !== 'paused' || units.length === 0) return;
    command += 1;
    const mine = command;
    const index = Math.max(state.index, 0);
    if (voiceTag === null || !utterance) {
      void start(index, mine);
      return;
    }
    const current = utterance;
    publish({ status: 'playing' });
    backend.resume().then(
      (resumed) => {
        if (mine !== command) return;
        if (!resumed) void speakUnit(index, mine);
        else if (!current.started) armWatchdog(current.id);
      },
      (error: unknown) => {
        if (mine === command) fail(error);
      },
    );
  }

  function stop(): void {
    command += 1;
    clearWatchdog();
    utterance = null;
    release();
    stopSleepTimer();
    publish({
      status: 'idle',
      index: units.length > 0 ? 0 : -1,
      range: null,
      failure: null,
      voiceProblem: null,
      sleepRemainingMs: null,
    });
  }

  /** Move to a paragraph. While listening it starts reading there; while paused it only moves the position. */
  function jump(target: number): void {
    if (units.length === 0) return;
    const index = Math.min(Math.max(target, 0), units.length - 1);
    const status = state.status;
    if (status === 'playing' || status === 'loading') {
      void play(index);
    } else if (status === 'paused') {
      command += 1;
      utterance = null; // resume() then speaks the new paragraph from its start
      publish({ index, range: null });
    } else if (status === 'error' || status === 'missing-voice') {
      void play(index);
    } else {
      publish({ index, range: null, status: 'idle' });
    }
  }

  function retry(): void {
    if (units.length === 0) return;
    voiceTag = null;
    void play(Math.max(state.index, 0));
  }

  /** After the user installed voice data and came back: check again, and make Play ready without starting by itself. */
  async function recheckVoice(): Promise<void> {
    if (state.status !== 'missing-voice') return;
    const mine = command;
    try {
      const check = await backend.checkVoice(lang);
      if (mine !== command) return;
      if (check.ok) {
        voiceTag = check.langTag;
        utterance = null;
        publish({
          status: 'paused',
          voiceProblem: null,
          failure: null,
          langTag: check.langTag,
        });
      }
    } catch {
      // still missing: the state stays as it is
    }
  }

  function setRate(rate: number): void {
    const next = clampRate(rate);
    storage?.set(TTS_RATE_STORAGE_KEY, String(next));
    publish({ rate: next });
    backend.setRate(next).catch(noop);
  }

  // ---- sleep timer -------------------------------------------------------------------------------------------

  function stopSleepTimer(): void {
    if (sleepInterval !== null) clearInterval(sleepInterval);
    sleepInterval = null;
  }

  function setSleepTimer(minutes: number | null): void {
    stopSleepTimer();
    if (minutes === null) {
      publish({ sleepRemainingMs: null });
      return;
    }
    publish({ sleepRemainingMs: minutes * 60_000 });
    sleepLast = Date.now();
    sleepInterval = setInterval(() => {
      const now = Date.now();
      const delta = now - sleepLast;
      sleepLast = now;
      const left = state.sleepRemainingMs;
      if (left === null || state.status !== 'playing') return; // time only counts while listening
      const remaining = left - delta;
      if (remaining <= 0) {
        stopSleepTimer();
        publish({ sleepRemainingMs: null });
        pause();
      } else {
        publish({ sleepRemainingMs: remaining });
      }
    }, sleepTickMs);
  }

  // ---- app lifecycle -----------------------------------------------------------------------------------------

  const offPause = options.lifecycle?.onPause(() => {
    if (backgroundPauseMs <= 0 || backgroundTimer !== null) return;
    backgroundTimer = setTimeout(() => {
      backgroundTimer = null;
      if (state.status === 'playing') pause();
    }, backgroundPauseMs);
  });
  const offResume = options.lifecycle?.onResume(() => {
    if (backgroundTimer !== null) clearTimeout(backgroundTimer);
    backgroundTimer = null;
    void recheckVoice();
  });

  return {
    engine: backend.engine,
    audible: backend.audible,
    canInstallVoice: backend.canInstallVoice,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load(next, nextLang) {
      command += 1;
      clearWatchdog();
      utterance = null;
      if (state.status !== 'idle') release();
      stopSleepTimer();
      units = next.filter((u) => u.text.trim().length > 0);
      if (nextLang !== lang) voiceTag = null;
      lang = nextLang;
      publish({
        status: 'idle',
        count: units.length,
        index: units.length > 0 ? 0 : -1,
        lang,
        langTag: voiceTag,
        range: null,
        failure: null,
        voiceProblem: null,
        sleepRemainingMs: null,
      });
    },
    speak(fromIndex) {
      void play(fromIndex ?? Math.max(state.index, 0));
    },
    pause,
    resume,
    stop,
    next() {
      if (state.index + 1 < units.length) jump(state.index + 1);
    },
    previous() {
      jump(state.index - 1);
    },
    repeat() {
      jump(state.index);
    },
    seekToUnit: jump,
    setRate,
    setSleepTimer,
    retry,
    async installVoice() {
      const opened = await backend.openInstallData().catch(() => false);
      if (!opened && !disposed) publish({ failure: 'install-failed' });
      else if (!disposed) publish({ failure: null });
      return opened;
    },
    onBoundary(listener) {
      boundaryListeners.add(listener);
      return () => {
        boundaryListeners.delete(listener);
      };
    },
    dispose() {
      disposed = true;
      command += 1;
      clearWatchdog();
      stopSleepTimer();
      if (backgroundTimer !== null) clearTimeout(backgroundTimer);
      backgroundTimer = null;
      offPause?.();
      offResume?.();
      stopListening();
      utterance = null;
      release();
      backend.dispose();
      listeners.clear();
      boundaryListeners.clear();
    },
  };
}

export interface CreateTtsOptions {
  lifecycle?: AppLifecycle | null;
  storage?: KeyValueStorage | null;
  /** Force the native engine (tests). Defaults to "running inside the Android app and the plugin is registered". */
  native?: boolean;
  plugin?: NativeTtsPlugin;
  /** `null` means "this browser has no speech synthesis" (tests). Defaults to the real browser API. */
  webSpeech?: WebSpeechApi | null;
  backgroundPauseMs?: number;
  startTimeoutMs?: number;
}

/**
 * The voice engine for this build: Android `TextToSpeech` inside the app; otherwise the browser voice (a preview);
 * otherwise the silent simulation. Never claims more than what is actually running: see `engine` on the result.
 */
export function createTts(options: CreateTtsOptions = {}): TextToSpeech {
  const native =
    options.native ??
    (Capacitor.isNativePlatform() && Capacitor.isPluginAvailable(NATIVE_TTS_PLUGIN_NAME));
  const webApi = options.webSpeech === undefined ? browserSpeechApi() : options.webSpeech;
  const backend = native
    ? createNativeBackend(options.plugin ?? NativeTts)
    : webApi
      ? createWebSpeechBackend(webApi)
      : createSimulationBackend();
  return createTtsService({
    backend,
    ...(options.storage !== undefined ? { storage: options.storage } : {}),
    ...(options.lifecycle !== undefined ? { lifecycle: options.lifecycle } : {}),
    ...(options.backgroundPauseMs !== undefined
      ? { backgroundPauseMs: options.backgroundPauseMs }
      : {}),
    ...(options.startTimeoutMs !== undefined ? { startTimeoutMs: options.startTimeoutMs } : {}),
  });
}
