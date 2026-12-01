/**
 * Shared types of the voice reader: what the UI sees (`TextToSpeech`, `TtsState`) and what an engine must provide
 * (`TtsBackend`). The three engines (Android, browser, simulation) live in `ttsBackends.ts`; the state machine that
 * drives any of them lives in `tts.ts`.
 */
export type TtsLang = 'ar' | 'en';

/** Which engine is really speaking. The UI says this honestly. */
export type TtsEngineKind = 'android-native' | 'web-speech' | 'simulation';

export interface SpeechUnit {
  /** Stable id of the article block that is spoken (used to highlight the paragraph being read). */
  id: string;
  text: string;
}

export type TtsStatus =
  | 'idle'
  /** Checking that the device has a voice for the language, before the first word. */
  | 'loading'
  | 'playing'
  | 'paused'
  /** The last paragraph was read. Play starts again from the top. */
  | 'finished'
  /** The engine failed. `failure` says how; Retry is offered. */
  | 'error'
  /** The device has no usable voice for the language. `voiceProblem` says why; installing data is offered when possible. */
  | 'missing-voice';

/** Why a language cannot be read on this device. */
export type VoiceProblem = 'missing-data' | 'not-supported' | 'no-engine';

export type TtsFailure = 'engine' | 'network' | 'audio-focus' | 'timeout' | 'install-failed';

/** The word being spoken, as UTF-16 offsets into the plain text of the paragraph `unitId`. Only some engines report it. */
export interface TtsRange {
  unitId: string;
  start: number;
  end: number;
}

export interface TtsState {
  status: TtsStatus;
  /** Index of the current paragraph, or -1 when nothing is loaded. */
  index: number;
  count: number;
  unitId: string | null;
  /** 0..1 through the article (paragraph index plus the spoken fraction of the current one when known). */
  progress: number;
  /** Speed multiplier, 0.5 to 2. */
  rate: number;
  /** Milliseconds until the sleep timer pauses playback, or null when no timer is set. */
  sleepRemainingMs: number | null;
  engine: TtsEngineKind;
  /** False only for the silent timer simulation. */
  audible: boolean;
  lang: TtsLang;
  /** The voice language tag that was verified on this device (such as `ar-SA`), or null before the first check. */
  langTag: string | null;
  /** True when the app can open the system voice-data installer. */
  canInstallVoice: boolean;
  voiceProblem: VoiceProblem | null;
  failure: TtsFailure | null;
  range: TtsRange | null;
}

export interface TtsBoundary {
  index: number;
  unitId: string;
}

export interface TextToSpeech {
  readonly engine: TtsEngineKind;
  readonly audible: boolean;
  readonly canInstallVoice: boolean;
  getState(): TtsState;
  subscribe(listener: (state: TtsState) => void): () => void;
  /** Replace the text to read. Stops any playback. Blank paragraphs are skipped. */
  load(units: readonly SpeechUnit[], lang: TtsLang): void;
  /** Start (or restart) reading from a paragraph; defaults to the current one. */
  speak(fromIndex?: number): void;
  pause(): void;
  /** Continue after a pause (from the last spoken word when the engine reports it); restarts after `finished`. */
  resume(): void;
  stop(): void;
  next(): void;
  previous(): void;
  /** Read the current paragraph again from its start. */
  repeat(): void;
  seekToUnit(index: number): void;
  setRate(rate: number): void;
  /** Pause automatically after N minutes of listening; `null` clears the timer. */
  setSleepTimer(minutes: number | null): void;
  /** Try again after `error` or `missing-voice`. */
  retry(): void;
  /** Opens the system voice-data installer (or the TTS settings). Resolves false when nothing could be opened. */
  installVoice(): Promise<boolean>;
  /** Called when reading moves to a new paragraph. Returns the unsubscribe function. */
  onBoundary(listener: (boundary: TtsBoundary) => void): () => void;
  dispose(): void;
}

// ---- engines ------------------------------------------------------------------------------------------------------

export type VoiceCheck = { ok: true; langTag: string } | { ok: false; problem: VoiceProblem };

export type BackendErrorKind =
  'missing-data' | 'not-supported' | 'engine' | 'network' | 'audio-focus' | 'timeout';

export class BackendError extends Error {
  readonly kind: BackendErrorKind;
  constructor(kind: BackendErrorKind, message?: string) {
    super(message ?? kind);
    this.name = 'BackendError';
    this.kind = kind;
  }
}

export interface BackendSpeakRequest {
  /** Unique per call. Every event of this speech carries it, so events of older speech can be ignored. */
  id: string;
  text: string;
  /** Verified voice tag from `checkVoice`. */
  langTag: string;
  rate: number;
  /** Continue from this offset of `text` (after a pause). */
  startOffset?: number;
}

/** What an engine reports back. Ranges are offsets into the exact `text` that was passed to `speak`. */
export interface TtsBackendListener {
  onStart(id: string): void;
  onRange(id: string, start: number, end: number): void;
  onDone(id: string): void;
  onError(id: string, kind: BackendErrorKind): void;
  /** The engine paused itself (another app took audio focus, headphones were unplugged). */
  onInterrupted(reason: string): void;
}

/** One engine. It speaks one paragraph at a time; the queue, auto-advance and state are the service's job. */
export interface TtsBackend {
  readonly engine: TtsEngineKind;
  readonly audible: boolean;
  readonly canInstallVoice: boolean;
  listen(listener: TtsBackendListener): () => void;
  /** Is there a usable voice for this language? Never falls back to another language. */
  checkVoice(lang: TtsLang): Promise<VoiceCheck>;
  /** Replaces whatever is speaking. Rejects with a `BackendError`. */
  speak(request: BackendSpeakRequest): Promise<void>;
  stop(): Promise<void>;
  /** Stops audio but remembers where it was, so `resume()` can continue. */
  pause(): Promise<void>;
  /** Resolves true when it continued; false when there was nothing to continue. */
  resume(): Promise<boolean>;
  /** Applies to the next speech; restarts the current one from its last position when playing. */
  setRate(rate: number): Promise<void>;
  openInstallData(): Promise<boolean>;
  dispose(): void;
}
