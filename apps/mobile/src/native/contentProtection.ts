/**
 * Content protection for patterns flagged `protected`.
 *
 * REAL IMPLEMENTATION (later task, Android only, must be tested on a device): a Capacitor plugin that sets
 * `WindowManager.LayoutParams.FLAG_SECURE` while a protected pattern is open (which blocks screenshots, screen
 * recording and blanks the recent-apps preview) and removes it again on close.
 *
 * The web implementation below does nothing and says so: browsers offer no reliable way to block screenshots, so the
 * reader must show an honest "deterrent only" message instead of claiming protection. Never fake it.
 */
export interface ContentProtectionState {
  /** True when this platform can actually block screenshots and blank the recents preview. */
  supported: boolean;
  /** True while protection is currently applied. Always false when `supported` is false. */
  active: boolean;
}

export interface ContentProtection {
  readonly platform: 'web' | 'android';
  /** Turn protection on for the pattern being read. Resolves with the true resulting state. */
  enable(): Promise<ContentProtectionState>;
  /** Turn protection off (pattern closed, app left the reader). Safe to call repeatedly. */
  disable(): Promise<ContentProtectionState>;
  getState(): ContentProtectionState;
}

export function createWebContentProtection(): ContentProtection {
  const state: ContentProtectionState = { supported: false, active: false };
  return {
    platform: 'web',
    enable: () => Promise.resolve({ ...state }),
    disable: () => Promise.resolve({ ...state }),
    getState: () => ({ ...state }),
  };
}
