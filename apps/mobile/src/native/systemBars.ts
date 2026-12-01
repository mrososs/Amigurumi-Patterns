import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core';

/** The resolved app theme (see `stores/preferences.ts`). */
export type BarTheme = 'light' | 'dark' | 'sepia';

/**
 * Colour of the status and navigation bar icons, from the APP's theme (not the phone's): the bars are transparent and the
 * app's background shows behind them, so a dark theme needs light icons and the light and sepia themes need dark icons.
 * `Dark` in Capacitor means "light content on a dark background".
 */
export function systemBarsStyleFor(theme: BarTheme): SystemBarsStyle {
  return theme === 'dark' ? SystemBarsStyle.Dark : SystemBarsStyle.Light;
}

/** What the function below needs from Capacitor; tests pass a fake. */
export interface SystemBarsBridge {
  isNative(): boolean;
  setStyle(style: SystemBarsStyle): Promise<void>;
}

const capacitorBridge: SystemBarsBridge = {
  isNative: () => Capacitor.isNativePlatform(),
  setStyle: (style) => SystemBars.setStyle({ style }),
};

/**
 * Applies the icon colour for `theme`. Does nothing in a browser. A failure (plugin missing on an old build) is swallowed:
 * contrast then falls back to the system default, it must never break the app.
 */
export function applySystemBarsTheme(
  theme: BarTheme,
  bridge: SystemBarsBridge = capacitorBridge,
): void {
  if (!bridge.isNative()) return;
  bridge.setStyle(systemBarsStyleFor(theme)).catch(() => undefined);
}
