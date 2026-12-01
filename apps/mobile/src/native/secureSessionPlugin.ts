import { registerPlugin } from '@capacitor/core';

/**
 * Bridge to the native Android plugin `SecureSession` (source: `apps/mobile/native/android/SecureSessionPlugin.java`, copied
 * into the generated Android project by `scripts/android-prepare.mjs`). It encrypts small values with an AES-256-GCM key that
 * lives in the Android Keystore and keeps them in a private SharedPreferences file.
 *
 * The plugin exists only inside the Android app. In a browser nothing is registered and none of these calls are made
 * (see `secureSession.ts`). The bridge is untyped at runtime, so every payload is parsed before it is trusted. Values are
 * secrets: nothing here logs them, and errors are reduced to a short code.
 */
export interface SecureSessionPluginApi {
  isAvailable(): Promise<unknown>;
  get(options: { key: string }): Promise<unknown>;
  set(options: { key: string; value: string }): Promise<unknown>;
  remove(options: { key: string }): Promise<unknown>;
  clear(): Promise<unknown>;
}

export const SECURE_SESSION_PLUGIN_NAME = 'SecureSession';

export const SecureSessionNative = registerPlugin<SecureSessionPluginApi>(
  SECURE_SESSION_PLUGIN_NAME,
);

/** What the Keystore probe reports. */
export interface NativeSecureSessionStatus {
  /** A full encrypt and decrypt round trip worked on this device. */
  available: boolean;
  /** The key lives in secure hardware (TEE or StrongBox), best effort. */
  secureHardware: boolean;
  sdkInt: number;
}

const UNAVAILABLE: NativeSecureSessionStatus = {
  available: false,
  secureHardware: false,
  sdkInt: 0,
};

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
}

/** Anything that is not a well-formed positive answer counts as "not available". */
export function parseAvailability(raw: unknown): NativeSecureSessionStatus {
  const r = record(raw);
  if (!r || r.available !== true) return UNAVAILABLE;
  return {
    available: true,
    secureHardware: r.secureHardware === true,
    sdkInt: typeof r.sdkInt === 'number' && Number.isFinite(r.sdkInt) ? r.sdkInt : 0,
  };
}

/** `{ value: string }` is a hit; `null`, a missing value or anything of another type is "absent". Never garbage. */
export function parseGetResult(raw: unknown): string | null {
  const r = record(raw);
  return r && typeof r.value === 'string' ? r.value : null;
}

/** The codes the plugin rejects with, plus the two the bridge itself can produce. */
export type SecureSessionErrorCode =
  'INVALID_ARGUMENT' | 'WRITE_FAILED' | 'KEYSTORE_ERROR' | 'UNIMPLEMENTED' | 'TIMEOUT' | 'UNKNOWN';

/** Reduces a rejection to a code. The message is dropped on purpose: it must never reach logs or the UI. */
export function secureSessionErrorCode(error: unknown): SecureSessionErrorCode {
  const code = record(error)?.code;
  switch (code) {
    case 'INVALID_ARGUMENT':
    case 'WRITE_FAILED':
    case 'KEYSTORE_ERROR':
    case 'UNIMPLEMENTED':
    case 'TIMEOUT':
      return code;
    default:
      return 'UNKNOWN';
  }
}

/** The only error type the secure session throws: a code, no message, no value. */
export class SecureSessionError extends Error {
  readonly code: SecureSessionErrorCode;
  constructor(code: SecureSessionErrorCode) {
    super(code);
    this.name = 'SecureSessionError';
    this.code = code;
  }
}
