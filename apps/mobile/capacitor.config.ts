/**
 * Capacitor configuration. The native Android project is NOT generated yet; that happens in a dedicated task
 * (`cap add android`) together with the real plugins (secure session, TTS, FLAG_SECURE; push and AdMob are later).
 * Nothing in this app relies on native behaviour until it has been tested on a device.
 */
const config = {
  appId: 'sa.amigurumi.patterns',
  appName: 'Amigurumi Patterns',
  webDir: 'dist',
  server: { androidScheme: 'https' },
} as const;

export default config;
