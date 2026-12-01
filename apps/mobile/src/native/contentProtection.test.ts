import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createContentProtection,
  mayShowProtected,
  type ContentProtection,
  type ContentProtectionPlugin,
  type NativeProtectionReport,
} from './contentProtection.ts';
import { parseNativeReport } from './contentProtectionPlugin.ts';

/**
 * A stand-in for the Capacitor bridge to the Android plugin: a fake WINDOW with a secure flag. Only the bridge is faked,
 * the service under test is the real one. `getState` answers from the fake window, like the real plugin does.
 */
function fakeWindow() {
  const calls: string[] = [];
  const behavior = {
    enable: 'ok' as 'ok' | 'reject' | 'ignored' | 'hang' | 'garbage',
    disable: 'ok' as 'ok' | 'reject' | 'ignored',
    getState: 'ok' as 'ok' | 'reject',
  };
  let secure = false;
  const report = (): NativeProtectionReport => ({
    secure,
    sdkInt: 34,
    desired: secure,
    recentsApi: true,
  });
  const plugin: ContentProtectionPlugin = {
    enable() {
      calls.push('enable');
      if (behavior.enable === 'reject') return Promise.reject(new Error('plugin-unavailable'));
      if (behavior.enable === 'hang') return new Promise<NativeProtectionReport>(() => undefined);
      if (behavior.enable === 'garbage') return Promise.resolve({} as NativeProtectionReport);
      if (behavior.enable === 'ok') secure = true;
      return Promise.resolve(report());
    },
    disable() {
      calls.push('disable');
      if (behavior.disable === 'reject') return Promise.reject(new Error('plugin-unavailable'));
      if (behavior.disable === 'ok') secure = false;
      return Promise.resolve(report());
    },
    getState() {
      calls.push('getState');
      if (behavior.getState === 'reject') return Promise.reject(new Error('no-activity'));
      return Promise.resolve(report());
    },
  };
  return {
    plugin,
    calls,
    behavior,
    /** What the window really has now. */
    get secure() {
      return secure;
    },
    /** The OS or an activity recreation clears the flag behind the app's back. */
    lose() {
      secure = false;
    },
    count: (name: string) => calls.filter((c) => c === name).length,
  };
}

let service: ContentProtection | null = null;
function native(win: ReturnType<typeof fakeWindow>, options: { timeoutMs?: number } = {}) {
  service = createContentProtection({
    native: true,
    platform: 'android',
    plugin: win.plugin,
    disableDelayMs: 50,
    ...options,
  });
  return service;
}
const status = () => service?.state.value.status;

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  service?.dispose();
  service = null;
  vi.useRealTimers();
});

/** Let queued native work and the disable debounce run. */
async function settle(ms = 200): Promise<void> {
  await vi.advanceTimersByTimeAsync(ms);
}

describe('web mode', () => {
  it('never calls a plugin, says the web cannot enforce, and shows content with an honest status', async () => {
    const win = fakeWindow();
    service = createContentProtection({ native: false, platform: 'web', plugin: win.plugin });
    expect(status()).toBe('idle');
    const lease = service.acquire('reader');
    await lease.ready;
    expect(status()).toBe('web-unsupported');
    expect(mayShowProtected(status() ?? 'idle')).toBe(true);
    expect(service.state.value.native).toBeNull();
    expect(win.calls).toEqual([]);
    lease();
    await settle();
    expect(status()).toBe('idle');
    expect(win.calls).toEqual([]);
  });
});

describe('reference counting', () => {
  it('turns the flag on at 0 to 1 only and off at 1 to 0 only, after the debounce', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const a = svc.acquire('route');
    await a.ready;
    expect(status()).toBe('native-enforced');
    expect(win.secure).toBe(true);
    const b = svc.acquire('toc-sheet');
    const c = svc.acquire('voice-sheet');
    await c.ready;
    expect(svc.state.value.count).toBe(3);
    expect(win.count('enable')).toBe(1);

    b();
    c();
    await settle();
    expect(win.count('disable')).toBe(0);
    expect(win.secure).toBe(true);

    a();
    expect(svc.state.value.count).toBe(0);
    expect(win.secure).toBe(true); // debounced: not cleared yet
    await settle();
    expect(win.count('disable')).toBe(1);
    expect(win.secure).toBe(false);
    expect(status()).toBe('idle');
  });

  it('treats the same owner twice as one reference and keeps it until both leases are released', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const first = svc.acquire('route');
    const second = svc.acquire('route');
    await second.ready;
    expect(svc.state.value.count).toBe(1);
    expect(svc.state.value.owners).toEqual(['route']);
    expect(win.count('enable')).toBe(1);
    first();
    await settle();
    expect(svc.state.value.count).toBe(1);
    expect(win.secure).toBe(true);
    second();
    await settle();
    expect(svc.state.value.count).toBe(0);
    expect(win.secure).toBe(false);
  });

  it('makes release idempotent and the count never negative, without touching other owners', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const a = svc.acquire('a');
    const b = svc.acquire('b');
    await b.ready;
    a();
    a();
    a();
    expect(svc.state.value.count).toBe(1);
    expect(svc.state.value.owners).toEqual(['b']);
    b();
    b();
    expect(svc.state.value.count).toBe(0);
    await settle();
    const again = svc.acquire('c');
    await again.ready;
    expect(svc.state.value.count).toBe(1);
    expect(win.secure).toBe(true);
  });

  it('never drops between two protected routes (re-acquire inside the debounce window)', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const first = svc.acquire('route');
    await first.ready;
    // Navigating to the next protected route: the new scope is taken before the old one is let go...
    const second = svc.acquire('route');
    first();
    // ...and even a gap between a release and the next acquire shorter than the debounce keeps the flag on.
    second();
    await vi.advanceTimersByTimeAsync(20);
    const third = svc.acquire('route');
    await third.ready;
    await settle();
    expect(win.count('disable')).toBe(0);
    expect(win.count('enable')).toBe(1);
    expect(win.secure).toBe(true);
    expect(status()).toBe('native-enforced');
  });

  it('enables again after a real release', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const first = svc.acquire('route');
    await first.ready;
    first();
    await settle();
    expect(win.secure).toBe(false);
    const lease = svc.acquire('route');
    await lease.ready;
    expect(win.count('enable')).toBe(2);
    expect(win.secure).toBe(true);
  });
});

describe('fail closed on native', () => {
  it('reports native-failed (content withheld) when the plugin call rejects, and recovers on retry', async () => {
    const win = fakeWindow();
    win.behavior.enable = 'reject';
    const svc = native(win);
    const lease = svc.acquire('reader');
    const snapshot = await lease.ready;
    expect(snapshot.status).toBe('native-failed');
    expect(snapshot.error).toBe('plugin-unavailable');
    expect(mayShowProtected(snapshot.status)).toBe(false);

    win.behavior.enable = 'ok';
    expect((await svc.retry()).status).toBe('native-enforced');
    expect(win.secure).toBe(true);
  });

  it('reports native-failed when getState does not confirm the flag, even though enable resolved', async () => {
    const win = fakeWindow();
    win.behavior.enable = 'ignored';
    const svc = native(win);
    const snapshot = await svc.acquire('reader').ready;
    expect(snapshot.status).toBe('native-failed');
    expect(snapshot.error).toBe('flag-not-set');
    expect(snapshot.native).toMatchObject({ secure: false, sdkInt: 34 });
  });

  it('reports native-failed when getState itself fails, or answers with garbage', async () => {
    const reading = fakeWindow();
    reading.behavior.getState = 'reject';
    expect((await native(reading).acquire('x').ready).status).toBe('native-failed');
    service?.dispose();

    const garbage = fakeWindow();
    garbage.behavior.enable = 'garbage';
    const svc = native(garbage);
    expect((await svc.acquire('x').ready).status).toBe('native-failed');
    expect(parseNativeReport({ secure: 'yes' })).toBeNull();
    expect(parseNativeReport(null)).toBeNull();
  });

  it('fails closed when the native call never answers (timeout)', async () => {
    const win = fakeWindow();
    win.behavior.enable = 'hang';
    const svc = native(win, { timeoutMs: 1000 });
    const pending = svc.acquire('reader');
    await vi.advanceTimersByTimeAsync(999);
    expect(status()).toBe('idle');
    expect(svc.state.value.pending).toBe(true);
    await vi.advanceTimersByTimeAsync(5);
    const snapshot = await pending.ready;
    expect(snapshot.status).toBe('native-failed');
    expect(snapshot.error).toBe('native-timeout');
  });

  it('keeps asking for the clear until the window confirms it, and never reports enforced for an idle screen', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const lease = svc.acquire('reader');
    await lease.ready;
    win.behavior.disable = 'reject';
    lease();
    await settle();
    expect(win.secure).toBe(true);
    expect(svc.state.value.error).toBe('plugin-unavailable');
    expect(status()).toBe('idle');

    win.behavior.disable = 'ok';
    await svc.verify();
    expect(win.secure).toBe(false);
    expect(svc.state.value.error).toBeNull();
  });
});

describe('re-assert on return to the app', () => {
  function setVisibility(value: DocumentVisibilityState): void {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
  }
  afterEach(() => {
    setVisibility('visible');
  });

  it('re-applies a lost flag after visibilitychange to visible, and does nothing while hidden', async () => {
    const win = fakeWindow();
    const svc = native(win);
    await svc.acquire('reader').ready;
    win.lose();
    expect(win.secure).toBe(false);

    setVisibility('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(5);
    expect(win.count('enable')).toBe(1);

    setVisibility('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle(5);
    expect(win.count('enable')).toBe(2);
    expect(win.secure).toBe(true);
    expect(status()).toBe('native-enforced');
  });

  it('re-applies on window focus and on pageshow, and does not enable again when the flag is still set', async () => {
    const win = fakeWindow();
    const svc = native(win);
    await svc.acquire('reader').ready;

    window.dispatchEvent(new Event('focus'));
    await settle(5);
    expect(win.count('enable')).toBe(1);

    win.lose();
    window.dispatchEvent(new Event('pageshow'));
    await settle(5);
    expect(win.count('enable')).toBe(2);
    expect(win.secure).toBe(true);
  });

  it('fails closed when the flag was lost and cannot be restored', async () => {
    const win = fakeWindow();
    const svc = native(win);
    await svc.acquire('reader').ready;
    win.lose();
    win.behavior.enable = 'ignored';
    const snapshot = await svc.verify();
    expect(snapshot.status).toBe('native-failed');
  });

  it('clears a flag that is still on when nothing protected is open (never stuck on)', async () => {
    const win = fakeWindow();
    const svc = native(win);
    const lease = svc.acquire('reader');
    await lease.ready;
    win.behavior.disable = 'ignored';
    lease();
    await settle();
    expect(win.secure).toBe(true);
    win.behavior.disable = 'ok';
    window.dispatchEvent(new Event('focus'));
    await settle(5);
    expect(win.secure).toBe(false);
  });

  it('stops listening after dispose', async () => {
    const win = fakeWindow();
    const svc = native(win);
    await svc.acquire('reader').ready;
    svc.dispose();
    const before = win.calls.length;
    window.dispatchEvent(new Event('focus'));
    await settle(5);
    expect(win.calls.length).toBe(before);
  });
});
