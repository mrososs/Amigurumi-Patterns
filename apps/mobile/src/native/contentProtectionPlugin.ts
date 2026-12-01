import { registerPlugin } from '@capacitor/core';

/**
 * Bridge to the native Android plugin `ContentProtectionPlugin` (source: `apps/mobile/native/android/`, copied into the
 * generated Android project by `scripts/android-prepare.mjs`). It sets `WindowManager.LayoutParams.FLAG_SECURE` on the
 * activity window, which blocks screenshots and screen recording and blanks the recent-apps preview.
 *
 * The plugin only exists inside the Android app. In a browser there is nothing registered and these calls are never made
 * (see `contentProtection.ts`): the web cannot block screenshots and must not pretend to.
 */

/** What the native side reports. `secure` is read back from the real window attributes, not from a remembered value. */
export interface NativeProtectionReport {
  /** `(window.attributes.flags & FLAG_SECURE) != 0`, read on the UI thread. */
  secure: boolean;
  /** `Build.VERSION.SDK_INT` of the device. */
  sdkInt: number;
  /** What the app last asked for (the plugin re-applies it when the activity starts or resumes). */
  desired: boolean;
  /** True when this device supports `setRecentsScreenshotEnabled` (API 33+). FLAG_SECURE also blanks recents below that. */
  recentsApi: boolean;
}

export interface ContentProtectionPlugin {
  enable(): Promise<NativeProtectionReport>;
  disable(): Promise<NativeProtectionReport>;
  getState(): Promise<NativeProtectionReport>;
}

export const ContentProtectionNative = registerPlugin<ContentProtectionPlugin>('ContentProtection');

/** The bridge is untyped at runtime: accept only a well-formed report, anything else counts as a failure. */
export function parseNativeReport(raw: unknown): NativeProtectionReport | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { secure, sdkInt, desired, recentsApi } = raw as Record<string, unknown>;
  if (typeof secure !== 'boolean' || typeof sdkInt !== 'number') return null;
  return {
    secure,
    sdkInt,
    desired: typeof desired === 'boolean' ? desired : secure,
    recentsApi: typeof recentsApi === 'boolean' ? recentsApi : false,
  };
}
