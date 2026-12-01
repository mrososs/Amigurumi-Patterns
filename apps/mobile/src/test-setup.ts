// Ionic web components are not needed in unit tests; tests mount presentational pieces or stub ion-* elements.
// Mirror the browser APIs happy-dom lacks that the app touches.
if (!('matchMedia' in globalThis)) {
  Object.defineProperty(globalThis, 'matchMedia', {
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }),
  });
}
