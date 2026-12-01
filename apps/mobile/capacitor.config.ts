/**
 * Capacitor configuration. The generated Android project lives in `android/` (git-ignored) and is branded and prepared by
 * `scripts/android-prepare.mjs` and `scripts/android-brand.mjs` (see docs/development/ANDROID-DEMO-BUILD.md).
 */
const config = {
  appId: 'sa.amigurumi.patterns',
  appName: 'Amigurumi Patterns',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  plugins: {
    /**
     * Status bar and navigation bar (Capacitor SystemBars, bundled with @capacitor/core).
     * - insetsHandling "native": on an old Android WebView (< 140) the WebView itself is padded and env(safe-area-inset-*)
     *   is 0; on WebView 140+ the page is edge to edge and env(safe-area-inset-*) holds the real values (the app has
     *   viewport-fit=cover). The app applies them ONCE, in theme/ionic.css: never both.
     * - initialViewportFitValueHint "cover": avoids a layout jump while the viewport-fit value is detected.
     * - style DEFAULT: the icon colour is then set from the APP theme at run time (native/systemBars.ts).
     */
    SystemBars: {
      insetsHandling: 'native',
      initialViewportFitValueHint: 'cover',
      style: 'DEFAULT',
    },
  },
} as const;

export default config;
