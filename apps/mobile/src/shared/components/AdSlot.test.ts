import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import type { AdPlacement } from '@amigurumi/contracts';
import { createAppI18n } from '@amigurumi/localization';
import AdSlot from './AdSlot.vue';
import { interleaveAds } from './interleave.ts';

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

function mountAd(locale: 'ar' | 'en', value = placement) {
  return mount(AdSlot, {
    props: { placement: value },
    global: { plugins: [createAppI18n(locale)] },
  });
}

describe('AdSlot', () => {
  it('reserves exactly the placement height so the layout never jumps', () => {
    const wrapper = mountAd('en');
    const style = wrapper.get('[data-testid="ad-slot"]').attributes('style') ?? '';
    expect(style).toContain('block-size: 120px');
    expect(style).toContain('min-block-size: 120px');

    const banner = mountAd('en', { ...placement, format: 'banner', reservedHeight: 60 });
    expect(banner.get('[data-testid="ad-slot"]').attributes('style')).toContain('block-size: 60px');
  });

  it('is labelled as an advertisement and as a prototype placeholder, in both languages', () => {
    const english = mountAd('en').text();
    expect(english).toContain('Advertisement');
    expect(english).toContain('Prototype placeholder');

    const arabic = mountAd('ar').text();
    expect(arabic).toContain('إعلان');
    expect(arabic).toContain('موضع تجريبي');
    expect(mountAd('ar').get('aside').attributes('aria-label')).toBe('إعلان');
  });

  it('requests nothing: it renders no iframe, script or image', () => {
    const wrapper = mountAd('en');
    expect(wrapper.find('iframe, script, img').exists()).toBe(false);
  });
});

describe('interleaveAds', () => {
  const items = Array.from({ length: 13 }, (_, index) => ({ id: `p${index + 1}` }));
  const keyOf = (item: { id: string }) => item.id;

  it('inserts an ad after every Nth card (everyNth = 6)', () => {
    const entries = interleaveAds(items, 6, keyOf);
    const kinds = entries.map((entry) => entry.kind);
    expect(kinds.indexOf('ad')).toBe(6);
    expect(entries.filter((entry) => entry.kind === 'ad')).toHaveLength(2);
    expect(entries.filter((entry) => entry.kind === 'item')).toHaveLength(13);
    expect(entries[13]?.kind).toBe('ad');
  });

  it('does not end the list with an ad, and does nothing when ads are off', () => {
    const six = interleaveAds(items.slice(0, 6), 6, keyOf);
    expect(six.at(-1)?.kind).toBe('item');
    expect(interleaveAds(items, null, keyOf).every((entry) => entry.kind === 'item')).toBe(true);
    expect(interleaveAds(items, undefined, keyOf)).toHaveLength(13);
  });

  it('gives every entry a unique key', () => {
    const keys = interleaveAds(items, 3, keyOf).map((entry) => entry.key);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
