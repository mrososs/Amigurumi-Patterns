import { afterEach, describe, expect, it, vi } from 'vitest';
import { mount } from '@vue/test-utils';
import { createAppI18n } from '@amigurumi/localization';

/**
 * "Publishing is simulated: nothing reaches the mobile app yet" is only true for the in-browser mock.
 * Against a real API (the client demo) the note must not appear at all.
 */
async function render(mode: 'mock' | 'staging') {
  vi.resetModules();
  vi.stubEnv('VITE_API_MODE', mode);
  if (mode !== 'mock') vi.stubEnv('VITE_API_BASE_URL', 'https://api.example.test');
  const { default: PrototypeNote } = await import('./PrototypeNote.vue');
  return mount(PrototypeNote, {
    props: { text: 'Publishing is simulated' },
    global: { plugins: [createAppI18n('en')] },
  });
}

describe('PrototypeNote', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('shows in prototype (mock) mode', async () => {
    const wrapper = await render('mock');
    expect(wrapper.text()).toContain('Publishing is simulated');
  });

  it('renders nothing against a real API', async () => {
    const wrapper = await render('staging');
    expect(wrapper.text()).toBe('');
    expect(wrapper.find('.ed-proto').exists()).toBe(false);
  });
});
