import type { PluginListenerHandle } from '@capacitor/core';
import {
  ANDROID_TTS_ERROR,
  parseNativeEvent,
  parseNativeStatus,
  rejectionCode,
  type NativeTtsEventName,
  type NativeTtsPlugin,
} from './ttsPlugin.ts';
import {
  BackendError,
  type BackendErrorKind,
  type BackendSpeakRequest,
  type TtsBackend,
  type TtsBackendListener,
  type TtsLang,
  type VoiceCheck,
  type VoiceProblem,
} from './ttsTypes.ts';

/**
 * The three engines behind the voice reader.
 * - `createNativeBackend`: Android `TextToSpeech` through the `NativeTts` plugin. The real thing; untested without a device.
 * - `createWebSpeechBackend`: the browser's `speechSynthesis`. A PREVIEW for development and the web build: voices and
 *   quality differ per browser and it is not the Android voice.
 * - `createSimulationBackend`: a silent timer, for browsers with no speech at all. It produces no sound.
 *
 * Every engine speaks ONE paragraph at a time and reports start / range / done / error with the id it was given.
 */

/** Voice tags tried per language, most specific first. */
export const LANGUAGE_TAGS: Record<TtsLang, readonly string[]> = {
  ar: ['ar-SA', 'ar'],
  en: ['en-US', 'en'],
};

const noop = (): void => undefined;

function listenerSet(): {
  add(listener: TtsBackendListener): () => void;
  each(call: (listener: TtsBackendListener) => void): void;
  clear(): void;
} {
  const all = new Set<TtsBackendListener>();
  return {
    add(listener) {
      all.add(listener);
      return () => {
        all.delete(listener);
      };
    },
    each(call) {
      for (const listener of [...all]) call(listener);
    },
    clear: () => {
      all.clear();
    },
  };
}

// ---- Android -------------------------------------------------------------------------------------------------------

function nativeErrorKind(code: number): BackendErrorKind {
  if (code === ANDROID_TTS_ERROR.notInstalledYet) return 'missing-data';
  if (code === ANDROID_TTS_ERROR.network || code === ANDROID_TTS_ERROR.networkTimeout) {
    return 'network';
  }
  return 'engine';
}

function nativeRejection(error: unknown): BackendError {
  switch (rejectionCode(error)) {
    case 'MISSING_DATA':
      return new BackendError('missing-data');
    case 'NOT_SUPPORTED':
      return new BackendError('not-supported');
    case 'AUDIO_FOCUS_DENIED':
      return new BackendError('audio-focus');
    default:
      return new BackendError('engine');
  }
}

const NATIVE_EVENTS: readonly NativeTtsEventName[] = [
  'ttsStart',
  'ttsRange',
  'ttsDone',
  'ttsError',
  'ttsInterrupted',
];

export function createNativeBackend(plugin: NativeTtsPlugin): TtsBackend {
  const listeners = listenerSet();
  const handles: Promise<PluginListenerHandle>[] = [];
  let attached = false;

  function dispatch(name: NativeTtsEventName, raw: unknown): void {
    switch (name) {
      case 'ttsStart': {
        const e = parseNativeEvent('ttsStart', raw);
        if (e) {
          listeners.each((l) => {
            l.onStart(e.id);
          });
        }
        return;
      }
      case 'ttsRange': {
        const e = parseNativeEvent('ttsRange', raw);
        if (e) {
          listeners.each((l) => {
            l.onRange(e.id, e.start, e.end);
          });
        }
        return;
      }
      case 'ttsDone': {
        const e = parseNativeEvent('ttsDone', raw);
        if (e) {
          listeners.each((l) => {
            l.onDone(e.id);
          });
        }
        return;
      }
      case 'ttsError': {
        const e = parseNativeEvent('ttsError', raw);
        if (e) {
          listeners.each((l) => {
            l.onError(e.id, nativeErrorKind(e.code));
          });
        }
        return;
      }
      case 'ttsInterrupted': {
        const e = parseNativeEvent('ttsInterrupted', raw);
        if (e) {
          listeners.each((l) => {
            l.onInterrupted(e.reason);
          });
        }
        return;
      }
    }
  }

  function attach(): void {
    if (attached) return;
    attached = true;
    for (const name of NATIVE_EVENTS) {
      const handle = plugin.addListener(name, (raw) => {
        dispatch(name, raw);
      });
      handle.catch(noop);
      handles.push(handle);
    }
  }

  return {
    engine: 'android-native',
    audible: true,
    canInstallVoice: true,
    listen: (l) => listeners.add(l),

    async checkVoice(lang): Promise<VoiceCheck> {
      attach();
      let problem: VoiceProblem = 'not-supported';
      for (const tag of LANGUAGE_TAGS[lang]) {
        let status;
        try {
          status = parseNativeStatus(await plugin.getStatus({ lang: tag }), tag);
        } catch {
          return { ok: false, problem: 'no-engine' };
        }
        if (!status.engineReady) return { ok: false, problem: 'no-engine' };
        if (status.availability === 'available') return { ok: true, langTag: tag };
        if (status.availability === 'missingData') problem = 'missing-data';
      }
      return { ok: false, problem };
    },

    async speak(request: BackendSpeakRequest): Promise<void> {
      attach();
      try {
        await plugin.speak({
          id: request.id,
          text: request.text,
          lang: request.langTag,
          rate: request.rate,
          ...(request.startOffset ? { startOffset: request.startOffset } : {}),
        });
      } catch (error) {
        throw nativeRejection(error);
      }
    },

    async stop() {
      await plugin.stop();
    },
    async pause() {
      await plugin.pause();
    },
    async resume() {
      try {
        const raw: unknown = await plugin.resume();
        return (
          typeof raw === 'object' && raw !== null && (raw as { resumed?: unknown }).resumed === true
        );
      } catch (error) {
        throw nativeRejection(error);
      }
    },
    async setRate(rate) {
      await plugin.setRate({ rate });
    },
    async openInstallData() {
      try {
        await plugin.openInstallData();
        return true;
      } catch {
        return false;
      }
    },
    dispose() {
      listeners.clear();
      for (const handle of handles) {
        handle.then((h) => h.remove()).catch(noop);
      }
      handles.length = 0;
      attached = false;
    },
  };
}

// ---- Browser -------------------------------------------------------------------------------------------------------

/** The part of the browser's speech API the backend uses, so tests can fake it. */
export interface WebSpeechApi {
  voices(): { lang: string; name: string }[];
  /** Calls back when the browser finishes loading its voice list (it is often empty at first). */
  onVoicesChanged(callback: () => void): () => void;
  speak(
    text: string,
    options: { lang: string; rate: number; voiceName: string | null },
    handlers: {
      start(): void;
      boundary(charIndex: number, charLength: number | null): void;
      end(): void;
      error(code: string): void;
    },
  ): void;
  cancel(): void;
}

/** The real browser API, or null when this browser has no speech synthesis. */
export function browserSpeechApi(): WebSpeechApi | null {
  const synth: SpeechSynthesis | undefined =
    typeof globalThis.speechSynthesis === 'undefined' ? undefined : globalThis.speechSynthesis;
  if (!synth || typeof SpeechSynthesisUtterance === 'undefined') return null;
  return {
    voices: () => synth.getVoices().map((v) => ({ lang: v.lang, name: v.name })),
    onVoicesChanged(callback) {
      synth.addEventListener('voiceschanged', callback);
      return () => {
        synth.removeEventListener('voiceschanged', callback);
      };
    },
    speak(text, options, handlers) {
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = options.lang;
      utterance.rate = options.rate;
      const voice = synth.getVoices().find((v) => v.name === options.voiceName);
      if (voice) utterance.voice = voice;
      utterance.onstart = () => {
        handlers.start();
      };
      utterance.onboundary = (event) => {
        if (event.name !== 'sentence') {
          const length = (event as { charLength?: number }).charLength;
          handlers.boundary(event.charIndex, typeof length === 'number' ? length : null);
        }
      };
      utterance.onend = () => {
        handlers.end();
      };
      utterance.onerror = (event) => {
        handlers.error(event.error);
      };
      synth.speak(utterance);
    },
    cancel: () => {
      synth.cancel();
    },
  };
}

/** End of the word that starts at `start` (browsers that report no `charLength`). */
export function wordEnd(text: string, start: number): number {
  let end = start;
  while (end < text.length && !/\s/u.test(text.charAt(end))) end += 1;
  return Math.max(end, Math.min(start + 1, text.length));
}

function languageMatches(tag: string, lang: TtsLang): boolean {
  return tag.toLowerCase().replace('_', '-').split('-')[0] === lang;
}

export function createWebSpeechBackend(
  api: WebSpeechApi,
  options: { voiceWaitMs?: number } = {},
): TtsBackend {
  const listeners = listenerSet();
  const voiceWaitMs = options.voiceWaitMs ?? 1500;
  let token = 0;
  let current: { id: string; text: string; langTag: string } | null = null;
  let voiceName: string | null = null;
  let rate = 1;
  let lastOffset = 0;
  let playing = false;
  let paused = false;

  function begin(offset: number): void {
    if (!current) return;
    token += 1;
    const mine = token;
    const speech = current;
    const text = speech.text.slice(offset);
    playing = true;
    api.cancel();
    api.speak(
      text,
      { lang: speech.langTag, rate, voiceName },
      {
        start() {
          if (mine !== token) return;
          listeners.each((l) => {
            l.onStart(speech.id);
          });
        },
        boundary(charIndex, charLength) {
          if (mine !== token) return;
          const start = offset + charIndex;
          const end =
            charLength && charLength > 0 ? start + charLength : wordEnd(speech.text, start);
          lastOffset = start;
          listeners.each((l) => {
            l.onRange(speech.id, start, Math.min(end, speech.text.length));
          });
        },
        end() {
          if (mine !== token) return;
          playing = false;
          current = null;
          listeners.each((l) => {
            l.onDone(speech.id);
          });
        },
        error(code) {
          if (mine !== token || code === 'canceled' || code === 'interrupted') return;
          playing = false;
          const kind: BackendErrorKind =
            code === 'language-unavailable' || code === 'voice-unavailable'
              ? 'missing-data'
              : code === 'network'
                ? 'network'
                : 'engine';
          listeners.each((l) => {
            l.onError(speech.id, kind);
          });
        },
      },
    );
  }

  async function waitForVoices(): Promise<{ lang: string; name: string }[]> {
    const now = api.voices();
    if (now.length > 0 || voiceWaitMs <= 0) return now;
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | null = null;
      const stop = api.onVoicesChanged(() => {
        const found = api.voices();
        if (found.length === 0) return;
        if (timer !== null) clearTimeout(timer);
        stop();
        resolve(found);
      });
      timer = setTimeout(() => {
        stop();
        resolve(api.voices());
      }, voiceWaitMs);
    });
  }

  return {
    engine: 'web-speech',
    audible: true,
    canInstallVoice: false,
    listen: (l) => listeners.add(l),

    async checkVoice(lang) {
      const voices = await waitForVoices();
      if (voices.length === 0) return { ok: false, problem: 'no-engine' };
      const tags = LANGUAGE_TAGS[lang];
      const matches = voices.filter((v) => languageMatches(v.lang, lang));
      if (matches.length === 0) return { ok: false, problem: 'missing-data' };
      // Prefer the most specific tag we know (ar-SA, en-US), else whatever the browser calls its voice.
      const preferred = matches.find(
        (v) => tags[0] !== undefined && v.lang.replace('_', '-') === tags[0],
      );
      const chosen = preferred ?? matches[0];
      if (!chosen) return { ok: false, problem: 'missing-data' };
      voiceName = chosen.name;
      return { ok: true, langTag: chosen.lang.replace('_', '-') };
    },

    speak(request) {
      current = { id: request.id, text: request.text, langTag: request.langTag };
      rate = request.rate;
      paused = false;
      lastOffset = request.startOffset ?? 0;
      begin(lastOffset);
      return Promise.resolve();
    },
    stop() {
      token += 1;
      playing = false;
      paused = false;
      current = null;
      api.cancel();
      return Promise.resolve();
    },
    pause() {
      if (playing && current) {
        token += 1; // the cancel below must not read as an error or a finish
        playing = false;
        paused = true;
        api.cancel();
      }
      return Promise.resolve();
    },
    resume() {
      if (!paused || !current) return Promise.resolve(false);
      paused = false;
      begin(lastOffset);
      return Promise.resolve(true);
    },
    setRate(next) {
      rate = next;
      if (playing && current) begin(lastOffset);
      return Promise.resolve();
    },
    openInstallData: () => Promise.resolve(false),
    dispose() {
      token += 1;
      api.cancel();
      listeners.clear();
    },
  };
}

// ---- Simulation ----------------------------------------------------------------------------------------------------

export interface SimulationOptions {
  /** Characters "spoken" per second at 1x. */
  charactersPerSecond?: number;
}

const MIN_UTTERANCE_MS = 900;

export function createSimulationBackend(options: SimulationOptions = {}): TtsBackend {
  const listeners = listenerSet();
  const cps = options.charactersPerSecond ?? 14;
  let current: { id: string; remainingMs: number } | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let startedAt = 0;
  let rate = 1;

  function clear(): void {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  }

  /** Media time (at 1x) left in the current speech. */
  function settle(): void {
    if (timer !== null && current) {
      current.remainingMs = Math.max(0, current.remainingMs - (Date.now() - startedAt) * rate);
    }
    clear();
  }

  function arm(): void {
    const speech = current;
    if (!speech) return;
    clear();
    startedAt = Date.now();
    timer = setTimeout(() => {
      timer = null;
      current = null;
      listeners.each((l) => {
        l.onDone(speech.id);
      });
    }, speech.remainingMs / rate);
  }

  return {
    engine: 'simulation',
    audible: false,
    canInstallVoice: false,
    listen: (l) => listeners.add(l),
    checkVoice: (lang) => Promise.resolve({ ok: true, langTag: LANGUAGE_TAGS[lang][0] ?? lang }),
    speak(request) {
      clear();
      rate = request.rate;
      const text = request.text;
      const offset = Math.min(request.startOffset ?? 0, text.length);
      const total = Math.max(MIN_UTTERANCE_MS, (text.length / cps) * 1000);
      const left = text.length === 0 ? total : total * (1 - offset / text.length);
      const id = request.id;
      current = { id, remainingMs: left };
      arm();
      queueMicrotask(() => {
        if (current?.id === id) {
          listeners.each((l) => {
            l.onStart(id);
          });
        }
      });
      return Promise.resolve();
    },
    stop() {
      clear();
      current = null;
      return Promise.resolve();
    },
    pause() {
      settle();
      return Promise.resolve();
    },
    resume() {
      if (!current || timer !== null) return Promise.resolve(false);
      arm();
      return Promise.resolve(true);
    },
    setRate(next) {
      const running = timer !== null;
      settle();
      rate = next;
      if (running) arm();
      return Promise.resolve();
    },
    openInstallData: () => Promise.resolve(false),
    dispose() {
      clear();
      current = null;
      listeners.clear();
    },
  };
}
