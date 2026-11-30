import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { createHarness, settle } from '../../shared/testing/harness.ts';

// Against a real API (local or staging) the prototype credentials must never be shown.
vi.mock('../../app/env.ts', () => ({
  env: { apiMode: 'local', apiBaseUrl: 'http://localhost:8787' },
}));

const { default: LoginPage } = await import('./pages/LoginPage.vue');

afterEach(() => {
  document.body.innerHTML = '';
});

describe('LoginPage outside prototype mode', () => {
  it('shows no credentials and no prototype hint', async () => {
    const h = createHarness();
    const wrapper = h.mountPage(LoginPage);
    await flushPromises();
    await settle(20);
    expect(wrapper.find('aside').exists()).toBe(false);
    expect(wrapper.text()).not.toContain('owner@amigurumi.test');
    expect(wrapper.text()).not.toContain('admin-password-1');
    expect(wrapper.text()).not.toContain('Prototype sign-in');
  });
});
