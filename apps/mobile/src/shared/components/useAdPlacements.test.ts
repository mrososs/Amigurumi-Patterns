import { afterEach, describe, expect, it, vi } from 'vitest';
import { ref } from 'vue';
import type { AdPlacement } from '@amigurumi/contracts';

const placement: AdPlacement = {
  id: '0190a000-0000-7000-8000-0000000000aa',
  slot: 'home-between-sections',
  provider: 'admob',
  format: 'native',
  adUnitId: 'ca-app-pub-3940256099942544/2247696110',
  testMode: true,
  enabled: true,
  everyNth: null,
  reservedHeight: 120,
  updatedAt: '2026-01-01T00:00:00.000Z',
};

vi.mock('@amigurumi/api-client', () => ({
  useApiQuery: () => ({ data: ref({ items: [placement] }) }),
}));

async function load(mode: 'mock' | 'staging') {
  vi.resetModules();
  vi.stubEnv('VITE_API_MODE', mode);
  if (mode !== 'mock') vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
  const { useAdPlacements } = await import('./useAdPlacements.ts');
  return useAdPlacements();
}

describe('useAdPlacements', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('offers the labelled placeholder in prototype (mock) mode', async () => {
    const ads = await load('mock');
    expect(ads.forSlot('home-between-sections')?.id).toBe(placement.id);
  });

  it('shows no fake advertisement against a real API until an ad network is wired up', async () => {
    const ads = await load('staging');
    expect(ads.placements.value).toEqual([]);
    expect(ads.forSlot('home-between-sections')).toBeUndefined();
  });
});
