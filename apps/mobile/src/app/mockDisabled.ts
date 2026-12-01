/**
 * Stands in for the in-browser mock API in RELEASE builds (`MOBILE_RELEASE_BUILD=1`, see vite.config.ts). The mock
 * adapter and its sample data are not part of the client demo APK. If a build were ever configured for mock mode, it
 * fails here with a clear message instead of silently showing invented content.
 */
export function createMockTransport(): never {
  throw new Error(
    'The mock API is not part of this build. Set VITE_API_MODE and VITE_API_BASE_URL.',
  );
}
