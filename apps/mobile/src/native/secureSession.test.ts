import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  SecureSessionError,
  createMemorySecureSession,
  createNativeSecureSession,
  createSecureSession,
} from './secureSession.ts';
import {
  parseAvailability,
  parseGetResult,
  secureSessionErrorCode,
} from './secureSessionPlugin.ts';
import { createFakePlugin } from './secureSessionFakes.ts';

afterEach(() => {
  vi.useRealTimers();
});

describe('bridge payload parsing', () => {
  it('accepts only a clean positive availability answer', () => {
    expect(parseAvailability({ available: true, secureHardware: true, sdkInt: 34 })).toEqual({
      available: true,
      secureHardware: true,
      sdkInt: 34,
    });
    expect(parseAvailability({ available: true })).toMatchObject({
      available: true,
      secureHardware: false,
      sdkInt: 0,
    });
    for (const bad of [
      null,
      undefined,
      'yes',
      1,
      [],
      {},
      { available: false },
      { available: 'true' },
    ]) {
      expect(parseAvailability(bad).available, JSON.stringify(bad)).toBe(false);
    }
  });

  it('turns anything that is not a string value into "absent", never garbage', () => {
    expect(parseGetResult({ value: 'abc' })).toBe('abc');
    expect(parseGetResult({ value: '' })).toBe('');
    for (const bad of [
      null,
      undefined,
      {},
      { value: null },
      { value: 5 },
      { value: {} },
      'abc',
      [],
    ]) {
      expect(parseGetResult(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('reduces a rejection to a code and drops the message', () => {
    expect(secureSessionErrorCode({ code: 'WRITE_FAILED', message: 'secret-in-message' })).toBe(
      'WRITE_FAILED',
    );
    expect(secureSessionErrorCode({ code: 'UNIMPLEMENTED' })).toBe('UNIMPLEMENTED');
    expect(secureSessionErrorCode(new Error('boom'))).toBe('UNKNOWN');
    expect(secureSessionErrorCode({ code: 'SOMETHING_ELSE' })).toBe('UNKNOWN');
    expect(secureSessionErrorCode(null)).toBe('UNKNOWN');
  });
});

describe('the factory never pretends', () => {
  it('on the web it is the memory session and says it is not persistent', async () => {
    const session = createSecureSession({ native: false });
    expect(session.persistent).toBe(false);
    expect(await session.ready()).toBe(false);
    await session.set('session', 'v');
    expect(await session.get('session')).toBe('v');
  });

  it('inside the app without the plugin it falls back to memory, persistent: false', async () => {
    // `Capacitor.isPluginAvailable('SecureSession')` is false in the test environment
    const session = createSecureSession({ native: true });
    expect(session.persistent).toBe(false);
    expect(await session.ready()).toBe(false);
  });

  it('inside the app with the plugin it is Keystore-backed only after the probe says so', async () => {
    const plugin = createFakePlugin();
    const session = createSecureSession({ native: true, plugin });
    expect(session.persistent).toBe(false); // not known yet
    expect(await session.ready()).toBe(true);
    expect(session.persistent).toBe(true);
    expect(plugin.calls).toEqual(['isAvailable']);
  });

  it('falls back to memory and reports persistent: false when the probe fails, however it fails', async () => {
    for (const setup of [
      (p: ReturnType<typeof createFakePlugin>) => {
        p.availability = { available: false };
      },
      (p: ReturnType<typeof createFakePlugin>) => {
        p.availability = 'garbage';
      },
      (p: ReturnType<typeof createFakePlugin>) => {
        p.rejectNext = { code: 'UNIMPLEMENTED' };
      },
    ]) {
      const plugin = createFakePlugin();
      setup(plugin);
      const session = createNativeSecureSession(plugin);
      await session.set('session', 'v');
      expect(session.persistent).toBe(false);
      expect(await session.get('session')).toBe('v');
      expect(plugin.data.size).toBe(0); // nothing was sent to the native layer
      expect(plugin.calls).toEqual(['isAvailable']);
    }
  });

  it('probes once, however many calls start together', async () => {
    const plugin = createFakePlugin();
    const session = createNativeSecureSession(plugin);
    await Promise.all([session.get('a'), session.get('b'), session.set('c', 'x'), session.ready()]);
    expect(plugin.calls.filter((c) => c === 'isAvailable')).toHaveLength(1);
  });
});

describe('Keystore-backed session over the bridge', () => {
  it('stores, reads, removes and clears through the plugin', async () => {
    const plugin = createFakePlugin();
    const session = createNativeSecureSession(plugin);
    expect(await session.get('session')).toBeNull();
    await session.set('session', '{"v":1}');
    expect(plugin.data.get('session')).toBe('{"v":1}');
    expect(await session.get('session')).toBe('{"v":1}');
    await session.remove('session');
    expect(await session.get('session')).toBeNull();
    await session.set('a', '1');
    await session.set('b', '2');
    await session.clear();
    expect(plugin.data.size).toBe(0);
  });

  it('never returns garbage: a malformed answer from the plugin is "absent"', async () => {
    const plugin = createFakePlugin();
    plugin.get = () => Promise.resolve({ value: 42 });
    const session = createNativeSecureSession(plugin);
    expect(await session.get('session')).toBeNull();
  });

  it('refuses bad entry names and oversized values before anything reaches the native layer', async () => {
    const plugin = createFakePlugin();
    const session = createNativeSecureSession(plugin);
    await expect(session.get('../etc')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(session.set('', 'v')).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(session.set('ok', 'x'.repeat(16 * 1024 + 1))).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    expect(plugin.calls.filter((c) => c !== 'isAvailable')).toEqual([]);
  });

  it('turns a native rejection into an error with a code only: no message, no value', async () => {
    const plugin = createFakePlugin();
    const session = createNativeSecureSession(plugin);
    await session.ready();
    plugin.rejectNext = { code: 'WRITE_FAILED', message: 'the-secret-value-leaked-here' };
    const error: unknown = await session
      .set('session', 'the-secret-value')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(SecureSessionError);
    expect((error as SecureSessionError).code).toBe('WRITE_FAILED');
    expect(JSON.stringify(error)).not.toContain('secret');
    expect((error as Error).message).toBe('WRITE_FAILED');
  });

  it('reports a hung native call as TIMEOUT instead of waiting forever', async () => {
    const plugin = createFakePlugin();
    const session = createNativeSecureSession(plugin, { timeoutMs: 20 });
    await session.ready();
    plugin.hang = true;
    await expect(session.get('session')).rejects.toMatchObject({ code: 'TIMEOUT' });
  });

  it('a hung probe means memory, not a hung app', async () => {
    const plugin = createFakePlugin();
    plugin.hang = true;
    const session = createNativeSecureSession(plugin, { timeoutMs: 20 });
    expect(await session.ready()).toBe(false);
    expect(session.persistent).toBe(false);
  });
});

describe('memory session', () => {
  it('is never persistent', async () => {
    const session = createMemorySecureSession();
    expect(session.persistent).toBe(false);
    await session.set('a', '1');
    await session.clear();
    expect(await session.get('a')).toBeNull();
  });
});
