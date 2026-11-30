import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import type { AdPlacement } from '@amigurumi/contracts';
import {
  createHarness,
  ok,
  setViewport,
  settle,
  type Handlers,
} from '../../shared/testing/harness.ts';
import { clearToasts } from '../../shared/composables/useToast.ts';
import { defaultPlacement, placementInput, validatePlacement } from './model.ts';
import AdvertisingPage from './pages/AdvertisingPage.vue';

const PLACEMENT: AdPlacement = {
  id: '0198f0a0-0000-7000-8000-00000000f101',
  slot: 'explore-grid',
  provider: 'admob',
  format: 'native',
  adUnitId: 'ca-app-pub-3940256099942544/2247696110',
  testMode: true,
  enabled: true,
  everyNth: 6,
  reservedHeight: 96,
  updatedAt: '2026-11-29T10:00:00.000Z',
};

describe('placement form model', () => {
  it('starts new placements switched off and in test mode', () => {
    const form = defaultPlacement('home-between-sections');
    expect(form).toMatchObject({ enabled: false, testMode: true });
  });

  it('sends everyNth only for the explore grid', () => {
    expect(
      placementInput({ ...defaultPlacement('home-between-sections'), adUnitId: 'u' }).everyNth,
    ).toBeNull();
    expect(placementInput({ ...defaultPlacement('explore-grid'), adUnitId: 'u' }).everyNth).toBe(6);
  });

  it('validates with the contract limits', () => {
    const base = { ...defaultPlacement('explore-grid'), adUnitId: 'unit' };
    expect(validatePlacement(base)).toEqual({});
    expect(validatePlacement({ ...base, adUnitId: '' })).toEqual({ adUnitId: true });
    expect(validatePlacement({ ...base, everyNth: 1 })).toEqual({ everyNth: true });
    expect(validatePlacement({ ...base, everyNth: 21 })).toEqual({ everyNth: true });
    expect(validatePlacement({ ...base, reservedHeight: 49 })).toEqual({ reservedHeight: true });
    expect(validatePlacement({ ...base, reservedHeight: 401 })).toEqual({ reservedHeight: true });
  });
});

describe('AdvertisingPage', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
    clearToasts();
  });

  async function mountPage(role: 'owner' | 'editor', extra: Handlers = {}) {
    const h = createHarness({
      role,
      handlers: { adminListAdPlacements: () => ok({ items: [PLACEMENT] }), ...extra },
    });
    const wrapper = h.mountPage(AdvertisingPage);
    await flushPromises();
    await settle();
    return { h, wrapper };
  }

  it('always labels the page as sample and test mode', async () => {
    const { wrapper } = await mountPage('editor');
    const notice = wrapper.find('[data-testid="ads-sample-notice"]');
    expect(notice.text()).toContain('No real ad provider is connected');
    expect(wrapper.text()).toContain('Test mode');
  });

  it('lists all three slots, including the ones not set up yet', async () => {
    const { wrapper } = await mountPage('owner');
    const text = wrapper.text();
    expect(text).toContain('Home · between sections');
    expect(text).toContain('Explore · between grid rows');
    expect(text).toContain('Reader · between major sections');
    expect(text).toContain('Not set up');
  });

  it('only owners can edit placements', async () => {
    const owner = await mountPage('owner');
    expect(owner.wrapper.findAll('li button')).toHaveLength(3);
    owner.wrapper.unmount();

    const editor = await mountPage('editor');
    expect(editor.wrapper.findAll('li button')).toHaveLength(0);
    expect(editor.wrapper.text()).toContain('Only owners can change advertising placements.');
  });

  it('replaces an existing placement (PUT) from the form', async () => {
    let sent: { id?: string; body?: unknown } = {};
    const { wrapper } = await mountPage('owner', {
      adminUpdateAdPlacement: (request) => {
        sent = { id: request.params.id, body: request.body };
        return ok(PLACEMENT);
      },
    });
    const edit = wrapper.findAll('li button').find((b) => b.text().includes('Edit'));
    await edit?.trigger('click');
    await settle();
    const height = wrapper.find('input[type="number"][min="50"]');
    await height.setValue('120');
    await wrapper.find('form').trigger('submit');
    await flushPromises();
    await settle();
    expect(sent.id).toBe(PLACEMENT.id);
    expect(sent.body).toMatchObject({
      slot: 'explore-grid',
      reservedHeight: 120,
      testMode: true,
      everyNth: 6,
    });
  });

  it('shows validation errors instead of saving an invalid placement', async () => {
    const { h, wrapper } = await mountPage('owner');
    const edit = wrapper.findAll('li button').find((b) => b.text().includes('Edit'));
    await edit?.trigger('click');
    await settle();
    await wrapper.find('input[type="number"][min="50"]').setValue('10');
    await wrapper.find('form').trigger('submit');
    await settle();
    expect(h.calls.some((c) => c.operationId === 'adminUpdateAdPlacement')).toBe(false);
    expect(wrapper.find('form').text()).toContain('Check the highlighted fields.');
  });
});
