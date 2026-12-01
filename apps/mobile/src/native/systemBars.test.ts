import { describe, expect, it, vi } from 'vitest';
import { SystemBarsStyle } from '@capacitor/core';
import { applySystemBarsTheme, systemBarsStyleFor, type SystemBarsBridge } from './systemBars.ts';

function fakeBridge(native: boolean, fail = false) {
  const setStyle = vi.fn(() => (fail ? Promise.reject(new Error('no plugin')) : Promise.resolve()));
  const bridge: SystemBarsBridge = { isNative: () => native, setStyle };
  return { bridge, setStyle };
}

describe('status and navigation bar icon colour', () => {
  it('follows the APP theme: light icons on dark, dark icons on light and sepia', () => {
    expect(systemBarsStyleFor('dark')).toBe(SystemBarsStyle.Dark);
    expect(systemBarsStyleFor('light')).toBe(SystemBarsStyle.Light);
    expect(systemBarsStyleFor('sepia')).toBe(SystemBarsStyle.Light);
  });

  it('is applied in the native app', () => {
    const { bridge, setStyle } = fakeBridge(true);
    applySystemBarsTheme('dark', bridge);
    expect(setStyle).toHaveBeenCalledExactlyOnceWith(SystemBarsStyle.Dark);
  });

  it('does nothing in a browser', () => {
    const { bridge, setStyle } = fakeBridge(false);
    applySystemBarsTheme('dark', bridge);
    expect(setStyle).not.toHaveBeenCalled();
  });

  it('never throws when the plugin fails', async () => {
    const { bridge } = fakeBridge(true, true);
    expect(() => {
      applySystemBarsTheme('light', bridge);
    }).not.toThrow();
    await Promise.resolve();
  });
});
