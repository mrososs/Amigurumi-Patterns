import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import {
  AgButton,
  AgChip,
  PhotoImage,
  ProgressBar,
  RELEASE_BLOCKED_STATUSES,
  StatePanel,
  allAssets,
} from './index.ts';

describe('AgButton', () => {
  it('is a real button, disabled while loading', () => {
    const wrapper = mount(AgButton, { props: { loading: true }, slots: { default: 'Save' } });
    expect(wrapper.find('button').exists()).toBe(true);
    expect(wrapper.attributes('disabled')).toBeDefined();
    expect(wrapper.attributes('aria-busy')).toBe('true');
  });
});

describe('AgChip', () => {
  it('exposes its pressed state to assistive tech', () => {
    const wrapper = mount(AgChip, { props: { selected: true }, slots: { default: 'Amigurumi' } });
    expect(wrapper.attributes('aria-pressed')).toBe('true');
    expect(wrapper.classes()).toContain('is-selected');
  });
});

describe('PhotoImage', () => {
  it('falls back to a labelled placeholder when the file fails to load', async () => {
    const wrapper = mount(PhotoImage, { props: { src: '/photos/missing.jpg', alt: 'Bunny' } });
    await wrapper.find('img').trigger('error');
    expect(wrapper.find('img').exists()).toBe(false);
    expect(wrapper.find('[role="img"]').attributes('aria-label')).toBe('Bunny');
  });

  it('shows the placeholder immediately when there is no source', () => {
    const wrapper = mount(PhotoImage, { props: { src: null, alt: 'Bunny' } });
    expect(wrapper.find('img').exists()).toBe(false);
  });
});

describe('ProgressBar', () => {
  it('clamps and reports its value', () => {
    const wrapper = mount(ProgressBar, { props: { value: 1.7, label: 'Reading progress' } });
    expect(wrapper.attributes('aria-valuenow')).toBe('100');
  });
});

describe('StatePanel', () => {
  it('announces itself politely and renders actions', () => {
    const wrapper = mount(StatePanel, {
      props: { title: 'Nothing yet' },
      slots: { default: '<button>Retry</button>' },
    });
    expect(wrapper.attributes('role')).toBe('status');
    expect(wrapper.find('button').exists()).toBe(true);
  });
});

describe('asset register', () => {
  it('never references a blocked asset', () => {
    for (const asset of allAssets()) expect(RELEASE_BLOCKED_STATUSES).not.toContain(asset.status);
  });

  it('gives every asset Arabic and English alt text', () => {
    for (const asset of allAssets()) {
      expect(asset.alt.ar.length).toBeGreaterThan(0);
      expect(asset.alt.en.length).toBeGreaterThan(0);
    }
  });
});
