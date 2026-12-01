import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';

/**
 * Bridge to the native Android plugin `NativeTts` (source: `apps/mobile/native/android/TextToSpeechPlugin.java`, copied into
 * the generated Android project by the Android preparation script). It wraps `android.speech.tts.TextToSpeech`.
 *
 * The plugin exists only inside the Android app. In a browser nothing is registered and none of these calls are made
 * (see `ttsBackends.ts`). The bridge is untyped at runtime, so every payload is parsed before it is trusted.
 */

/** How well a language works on the device's engine. */
export type NativeLanguageAvailability = 'available' | 'missingData' | 'notSupported';

export interface NativeTtsVoice {
  name: string;
  lang: string;
  quality: number;
  networkRequired: boolean;
  /** False when the engine lists the voice but its data is not downloaded. */
  installed: boolean;
}

export interface NativeTtsStatus {
  /** False when no engine is installed or it failed to start. */
  engineReady: boolean;
  engine: string | null;
  sdkInt: number;
  lang: string;
  availability: NativeLanguageAvailability;
  voices: NativeTtsVoice[];
  /** True on API 26+, where the engine can report the word being spoken. */
  rangeEvents: boolean;
}

export interface NativeSpeakRequest {
  /** Unique per speak call; every event carries it back. */
  id: string;
  text: string;
  /** BCP-47 tag such as `ar-SA`. */
  lang: string;
  rate: number;
  /** Start reading at this UTF-16 offset of `text` (used to continue after a pause). */
  startOffset?: number;
}

export interface NativeTtsEvents {
  ttsStart: { id: string };
  ttsRange: { id: string; start: number; end: number };
  ttsDone: { id: string };
  ttsError: { id: string; code: number };
  /** The plugin already paused itself (audio focus lost, headset unplugged). */
  ttsInterrupted: {
    id: string;
    reason: 'focusLoss' | 'focusLossTransient' | 'noisy';
    offset: number;
  };
}

export type NativeTtsEventName = keyof NativeTtsEvents;

export interface NativeTtsPlugin {
  getStatus(options: { lang: string }): Promise<unknown>;
  getVoices(): Promise<unknown>;
  speak(request: NativeSpeakRequest): Promise<void>;
  stop(): Promise<void>;
  /** Android has no true pause: the plugin stops and remembers the offset. */
  pause(): Promise<unknown>;
  resume(): Promise<unknown>;
  setRate(options: { rate: number }): Promise<unknown>;
  openInstallData(): Promise<unknown>;
  addListener(
    eventName: NativeTtsEventName,
    listener: (event: unknown) => void,
  ): Promise<PluginListenerHandle>;
}

export const NativeTts = registerPlugin<NativeTtsPlugin>('NativeTts');

export const NATIVE_TTS_PLUGIN_NAME = 'NativeTts';

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

function parseVoice(raw: unknown): NativeTtsVoice | null {
  const v = record(raw);
  if (!v || typeof v.name !== 'string' || typeof v.lang !== 'string') return null;
  return {
    name: v.name,
    lang: v.lang,
    quality: typeof v.quality === 'number' ? v.quality : 0,
    networkRequired: v.networkRequired === true,
    installed: v.installed !== false,
  };
}

/** Anything that is not a well-formed status counts as "engine not ready". */
export function parseNativeStatus(raw: unknown, lang: string): NativeTtsStatus {
  const s = record(raw);
  const none: NativeTtsStatus = {
    engineReady: false,
    engine: null,
    sdkInt: 0,
    lang,
    availability: 'notSupported',
    voices: [],
    rangeEvents: false,
  };
  if (!s || s.engineReady !== true) return none;
  const availability: NativeLanguageAvailability =
    s.availability === 'available' || s.availability === 'missingData'
      ? s.availability
      : 'notSupported';
  const voices = Array.isArray(s.voices)
    ? s.voices.map(parseVoice).filter((v): v is NativeTtsVoice => v !== null)
    : [];
  return {
    engineReady: true,
    engine: typeof s.engine === 'string' ? s.engine : null,
    sdkInt: typeof s.sdkInt === 'number' ? s.sdkInt : 0,
    lang,
    availability,
    voices,
    rangeEvents: s.rangeEvents === true,
  };
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value !== '' ? value : null;
}

function int(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** Validates one event payload from the bridge; returns null for anything malformed (it is then ignored). */
export function parseNativeEvent<K extends NativeTtsEventName>(
  name: K,
  raw: unknown,
): NativeTtsEvents[K] | null {
  const e = record(raw);
  const id = e ? text(e.id) : null;
  if (!e || id === null) return null;
  switch (name) {
    case 'ttsStart':
    case 'ttsDone':
      return { id } as NativeTtsEvents[K];
    case 'ttsRange': {
      const start = int(e.start);
      const end = int(e.end);
      if (start === null || end === null || start < 0 || end < start) return null;
      return { id, start, end } as NativeTtsEvents[K];
    }
    case 'ttsError':
      return { id, code: int(e.code) ?? -1 } as NativeTtsEvents[K];
    case 'ttsInterrupted': {
      const reason = e.reason;
      if (reason !== 'focusLoss' && reason !== 'focusLossTransient' && reason !== 'noisy')
        return null;
      return { id, reason, offset: int(e.offset) ?? 0 } as NativeTtsEvents[K];
    }
    default:
      return null;
  }
}

/** Android `TextToSpeech` error codes the product cares about. */
export const ANDROID_TTS_ERROR = {
  notInstalledYet: -9,
  networkTimeout: -7,
  network: -6,
} as const;

/** Rejection codes the plugin uses for `speak()` when the language is not usable. */
export function rejectionCode(error: unknown): string {
  const e = record(error);
  if (e && typeof e.code === 'string') return e.code;
  if (e && typeof e.message === 'string') return e.message;
  return 'UNKNOWN';
}
