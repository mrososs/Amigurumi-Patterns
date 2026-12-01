import type { PluginListenerHandle } from '@capacitor/core';
import type { NativeTtsEventName, NativeTtsPlugin, NativeSpeakRequest } from './ttsPlugin.ts';
import type {
  BackendErrorKind,
  BackendSpeakRequest,
  TtsBackend,
  TtsBackendListener,
  VoiceCheck,
} from './ttsTypes.ts';

/**
 * Test doubles for the voice reader. They fake ONLY the engine edge (the Capacitor bridge / the engine), never the service
 * under test. Not imported by app code.
 */

/** Let promise continuations run (the service awaits the engine). */
export async function settle(times = 6): Promise<void> {
  for (let i = 0; i < times; i += 1) await Promise.resolve();
}

export interface FakeBackend {
  backend: TtsBackend;
  calls: string[];
  speaks: BackendSpeakRequest[];
  rates: number[];
  /** What `checkVoice` answers. Change it between calls. */
  check: { value: VoiceCheck | Promise<VoiceCheck> };
  checked: string[];
  /** When set, `speak` rejects with it. */
  speakError: { value: unknown };
  /** What `resume` answers. */
  resumes: { value: boolean };
  /** What `openInstallData` answers. */
  installs: { value: boolean };
  listenerCount(): number;
  last(): BackendSpeakRequest;
  emit: {
    start(id: string): void;
    range(id: string, start: number, end: number): void;
    done(id: string): void;
    error(id: string, kind: BackendErrorKind): void;
    interrupted(reason: string): void;
  };
}

export function createFakeBackend(
  options: { engine?: TtsBackend['engine']; canInstallVoice?: boolean } = {},
): FakeBackend {
  const listeners = new Set<TtsBackendListener>();
  const calls: string[] = [];
  const speaks: BackendSpeakRequest[] = [];
  const rates: number[] = [];
  const checked: string[] = [];
  const check: FakeBackend['check'] = { value: { ok: true, langTag: 'xx-XX' } };
  const speakError: FakeBackend['speakError'] = { value: null };
  const resumes = { value: true };
  const installs = { value: true };

  const each = (call: (l: TtsBackendListener) => void): void => {
    for (const l of [...listeners]) call(l);
  };

  const backend: TtsBackend = {
    engine: options.engine ?? 'android-native',
    audible: true,
    canInstallVoice: options.canInstallVoice ?? true,
    listen(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    checkVoice(lang) {
      calls.push(`check:${lang}`);
      checked.push(lang);
      const answer = check.value;
      return Promise.resolve(answer);
    },
    speak(request) {
      calls.push('speak');
      speaks.push(request);
      if (speakError.value !== null) {
        const reason = speakError.value;
        return Promise.reject(
          reason instanceof Error
            ? reason
            : new Error(typeof reason === 'string' ? reason : 'rejected'),
        );
      }
      return Promise.resolve();
    },
    stop() {
      calls.push('stop');
      return Promise.resolve();
    },
    pause() {
      calls.push('pause');
      return Promise.resolve();
    },
    resume() {
      calls.push('resume');
      return Promise.resolve(resumes.value);
    },
    setRate(rate) {
      calls.push('setRate');
      rates.push(rate);
      return Promise.resolve();
    },
    openInstallData() {
      calls.push('install');
      return Promise.resolve(installs.value);
    },
    dispose() {
      calls.push('dispose');
      listeners.clear();
    },
  };

  return {
    backend,
    calls,
    speaks,
    rates,
    check,
    checked,
    speakError,
    resumes,
    installs,
    listenerCount: () => listeners.size,
    last() {
      const request = speaks[speaks.length - 1];
      if (!request) throw new Error('nothing was spoken');
      return request;
    },
    emit: {
      start: (id) => {
        each((l) => {
          l.onStart(id);
        });
      },
      range: (id, start, end) => {
        each((l) => {
          l.onRange(id, start, end);
        });
      },
      done: (id) => {
        each((l) => {
          l.onDone(id);
        });
      },
      error: (id, kind) => {
        each((l) => {
          l.onError(id, kind);
        });
      },
      interrupted: (reason) => {
        each((l) => {
          l.onInterrupted(reason);
        });
      },
    },
  };
}

export interface FakeNativePlugin {
  plugin: NativeTtsPlugin;
  calls: string[];
  speaks: NativeSpeakRequest[];
  /** Answer for `getStatus` by language tag. */
  status: Map<string, unknown>;
  /** When set, `speak` rejects with `{ code }` (the plugin's rejection codes). */
  speakRejection: { code: string | null };
  resumeAnswer: { value: unknown };
  installRejects: { value: boolean };
  removed: string[];
  /** Deliver an event from "native". */
  emit(name: NativeTtsEventName, payload: unknown): void;
}

export function createFakeNativePlugin(): FakeNativePlugin {
  const handlers = new Map<NativeTtsEventName, (event: unknown) => void>();
  const calls: string[] = [];
  const speaks: NativeSpeakRequest[] = [];
  const status = new Map<string, unknown>();
  const speakRejection: { code: string | null } = { code: null };
  const resumeAnswer = { value: { resumed: true } as unknown };
  const installRejects = { value: false };
  const removed: string[] = [];

  const plugin: NativeTtsPlugin = {
    getStatus({ lang }) {
      calls.push(`getStatus:${lang}`);
      return Promise.resolve(status.get(lang));
    },
    getVoices: () => Promise.resolve({ voices: [] }),
    speak(request) {
      calls.push('speak');
      speaks.push(request);
      if (speakRejection.code !== null) {
        return Promise.reject(Object.assign(new Error('rejected'), { code: speakRejection.code }));
      }
      return Promise.resolve();
    },
    stop() {
      calls.push('stop');
      return Promise.resolve();
    },
    pause() {
      calls.push('pause');
      return Promise.resolve({ paused: true });
    },
    resume() {
      calls.push('resume');
      return Promise.resolve(resumeAnswer.value);
    },
    setRate({ rate }) {
      calls.push(`setRate:${rate}`);
      return Promise.resolve({ rate });
    },
    openInstallData() {
      calls.push('openInstallData');
      return installRejects.value ? Promise.reject(new Error('NO_ACTIVITY')) : Promise.resolve({});
    },
    addListener(eventName, listener) {
      handlers.set(eventName, listener);
      const handle: PluginListenerHandle = {
        remove: () => {
          removed.push(eventName);
          handlers.delete(eventName);
          return Promise.resolve();
        },
      };
      return Promise.resolve(handle);
    },
  };

  return {
    plugin,
    calls,
    speaks,
    status,
    speakRejection,
    resumeAnswer,
    installRejects,
    removed,
    emit(name, payload) {
      handlers.get(name)?.(payload);
    },
  };
}

/** A native status payload as the Java plugin builds it. */
export function nativeStatus(
  availability: 'available' | 'missingData' | 'notSupported',
  extra: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    engineReady: true,
    engine: 'com.google.android.tts',
    sdkInt: 34,
    availability,
    voices: [],
    rangeEvents: true,
    ...extra,
  };
}
