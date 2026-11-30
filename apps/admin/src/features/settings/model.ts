/** What the prototype-status panel lists. Keys map to `adminMisc.settings.prototype.items.*`. */
export const PROTOTYPE_ITEMS = ['data', 'upload', 'analytics', 'ads', 'push', 'auth'] as const;
export type PrototypeItem = (typeof PROTOTYPE_ITEMS)[number];

/**
 * Whether an item is simulated for the given API mode. Analytics figures, ad delivery and push delivery
 * stay simulated even against a real API until their providers exist.
 */
export function isSimulated(item: PrototypeItem, apiMode: 'mock' | 'local' | 'staging'): boolean {
  if (apiMode === 'mock') return true;
  return item === 'analytics' || item === 'ads' || item === 'push';
}
