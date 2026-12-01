import { createWebAds, type AdService } from './ads.ts';
import { createContentProtection, type ContentProtection } from './contentProtection.ts';
import { createWebLifecycle, type AppLifecycle } from './lifecycle.ts';
import { createWebPush, type PushService } from './push.ts';
import { createSecureSession, type SecureSession } from './secureSession.ts';
import { createTts, type TextToSpeech } from './tts.ts';

export * from './ads.ts';
export * from './contentProtection.ts';
export * from './lifecycle.ts';
export * from './push.ts';
export * from './secureSession.ts';
export * from './storage.ts';
export * from './tts.ts';

/**
 * The native capability registry. Screens never import a plugin: they ask for a service here, so the web
 * build (browser fallbacks below) and the Capacitor Android build (real plugins, a later task tested on a device)
 * differ only in what `createNativeServices()` returns.
 */
export interface NativeServices {
  contentProtection: ContentProtection;
  push: PushService;
  ads: AdService;
  lifecycle: AppLifecycle;
  secureSession: SecureSession;
  /** Creates a fresh voice engine (one per reader screen). */
  createTts: () => TextToSpeech;
}

export function createNativeServices(): NativeServices {
  const lifecycle = createWebLifecycle();
  return {
    contentProtection: createContentProtection(),
    push: createWebPush(),
    ads: createWebAds(),
    lifecycle,
    // Android Keystore inside the app (when the plugin is there and its probe passes), memory with `persistent: false` elsewhere.
    secureSession: createSecureSession(),
    createTts: () => createTts({ lifecycle }),
  };
}

let services: NativeServices | null = null;

/** The app-wide services, created on first use. */
export function useNative(): NativeServices {
  services ??= createNativeServices();
  return services;
}

/** Test hook and future Capacitor bootstrap: replace some or all services. */
export function setNativeServices(overrides: Partial<NativeServices> | null): void {
  services = overrides === null ? null : { ...useNative(), ...overrides };
}
