import { describe, expect, it, vi } from 'vitest';
import { createContentProtection } from './contentProtection.ts';
import { createWebLifecycle } from './lifecycle.ts';
import { createMemorySecureSession } from './secureSession.ts';
import { createWebAds } from './ads.ts';
import { createWebPush } from './push.ts';
import { createNativeServices, setNativeServices, useNative } from './index.ts';

// The voice engine itself is covered by ttsService.test.ts, ttsBackends.test.ts and ttsPlugin.test.ts.

describe('native service fallbacks (the real plugins are a later task tested on a device)', () => {
  it('content protection reports honestly that the web cannot block screenshots', async () => {
    const protection = createContentProtection({ native: false, platform: 'web' });
    expect(protection.platform).toBe('web');
    expect(protection.state.value.status).toBe('idle');
    const release = protection.acquire('test');
    await release.ready;
    expect(protection.state.value.status).toBe('web-unsupported');
    expect(protection.state.value.native).toBeNull();
    release();
    expect(protection.state.value.status).toBe('idle');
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
    const fake = createContentProtection({ native: false, platform: 'web' });
    setNativeServices({ contentProtection: fake });
    expect(useNative().contentProtection).toBe(fake);
    expect(useNative().push.supported).toBe(false);
    setNativeServices(null);
    expect(useNative().contentProtection).not.toBe(fake);
    // In a browser the voice is never the Android engine: it is the browser preview or the silent simulation.
    const tts = createNativeServices().createTts();
    expect(tts.engine).not.toBe('android-native');
    tts.dispose();
  });
});
