import { afterEach, describe, expect, it, vi } from 'vitest';
import { installAndroidBack, uninstallAndroidBack, type BackButtonSource } from './androidBack.ts';
import type { BackDeps } from './backNavigation.ts';
import { clearBackClosables, registerBackClosable } from './backRegistry.ts';

/** A stand-in for the `@capacitor/app` plugin that keeps the registered listeners. */
function fakeSource() {
  const listeners: (() => void)[] = [];
  const removed = vi.fn();
  const source: BackButtonSource = {
    addListener: (_event, listener) => {
      const entry = () => {
        listener({ canGoBack: true });
      };
      listeners.push(entry);
      return Promise.resolve({
        remove: () => {
          listeners.splice(listeners.indexOf(entry), 1);
          removed();
          return Promise.resolve();
        },
      });
    },
  };
  return {
    source,
    listeners,
    removed,
    press: () => {
      for (const listener of [...listeners]) listener();
    },
  };
}

function fakeDeps() {
  const calls: string[] = [];
  /** Everything the app passes; the two closers default to the real overlay finder and the registry. */
  const base: Omit<BackDeps, 'closeOverlay' | 'closeTemporaryUi'> = {
    restorePhase: () => 'ready',
    currentPath: () => '/pattern/1',
    onboardingSeen: () => true,
    canGoBack: () => true,
    goBack: () => {
      calls.push('goBack');
    },
    replace: (path) => {
      calls.push(`replace ${path}`);
    },
    showExitHint: () => {
      calls.push('hint');
    },
    exitApp: () => {
      calls.push('exit');
    },
    now: () => 0,
  };
  const deps: BackDeps = { ...base, closeOverlay: () => false, closeTemporaryUi: () => false };
  return { deps, base, calls };
}

afterEach(async () => {
  await uninstallAndroidBack();
  clearBackClosables();
});

describe('installAndroidBack', () => {
  it('registers a single backButton listener however many times it is called', async () => {
    const { source, listeners } = fakeSource();
    const { deps } = fakeDeps();
    const options = { isNative: () => true, source, deps };

    // Two calls in the same tick (start-up plus a hot reload, a remount) and a later one.
    const [first, second] = await Promise.all([
      installAndroidBack(options),
      installAndroidBack(options),
    ]);
    const third = await installAndroidBack(options);

    expect([first, second, third]).toEqual([true, true, true]);
    expect(listeners).toHaveLength(1);
  });

  it('a press runs the handler once and navigates through the deps', async () => {
    const { source, press } = fakeSource();
    const { deps, calls } = fakeDeps();
    await installAndroidBack({ isNative: () => true, source, deps });
    press();
    expect(calls).toEqual(['goBack']);
  });

  it('registers nothing in a browser: the normal history back is left alone', async () => {
    const { source, listeners } = fakeSource();
    const { deps } = fakeDeps();
    const add = vi.spyOn(source, 'addListener');
    expect(await installAndroidBack({ isNative: () => false, source, deps })).toBe(false);
    expect(add).not.toHaveBeenCalled();
    expect(listeners).toHaveLength(0);
  });

  it('can be removed and registered again, still as one listener', async () => {
    const { source, listeners, removed } = fakeSource();
    const { deps } = fakeDeps();
    await installAndroidBack({ isNative: () => true, source, deps });
    await uninstallAndroidBack();
    expect(removed).toHaveBeenCalledTimes(1);
    expect(listeners).toHaveLength(0);
    await installAndroidBack({ isNative: () => true, source, deps });
    expect(listeners).toHaveLength(1);
  });

  it('a failed registration can be retried', async () => {
    const failing: BackButtonSource = { addListener: () => Promise.reject(new Error('no plugin')) };
    const { source, listeners } = fakeSource();
    const { deps } = fakeDeps();
    expect(await installAndroidBack({ isNative: () => true, source: failing, deps })).toBe(false);
    expect(await installAndroidBack({ isNative: () => true, source, deps })).toBe(true);
    expect(listeners).toHaveLength(1);
  });

  it('uses the temporary-UI registry by default: a registered closable takes the press before the route', async () => {
    const { source, press } = fakeSource();
    const { base: deps, calls } = fakeDeps();
    const closed = vi.fn();
    registerBackClosable(() => {
      closed();
      return true;
    });
    await installAndroidBack({ isNative: () => true, source, deps });
    press();
    expect(closed).toHaveBeenCalledTimes(1);
    expect(calls).toEqual([]);
  });
});
