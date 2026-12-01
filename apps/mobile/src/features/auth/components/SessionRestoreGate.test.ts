import { describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { mount } from '@vue/test-utils';
import { ApiClientError } from '@amigurumi/api-client';
import { createAppI18n } from '@amigurumi/localization';
import { provideSessionRestore, type SessionRestore } from '../../../app/sessionRestore.ts';
import { useRestoreStore } from '../../../stores/sessionRestore.ts';
import SessionRestoreGate from './SessionRestoreGate.vue';

function mountGate(restore?: SessionRestore) {
  const pinia = createPinia();
  setActivePinia(pinia);
  const wrapper = mount(SessionRestoreGate, {
    global: {
      plugins: [
        pinia,
        createAppI18n('en'),
        {
          install: (app) => {
            if (restore) provideSessionRestore(app, restore);
          },
        },
      ],
    },
  });
  return { wrapper, state: useRestoreStore() };
}

describe('SessionRestoreGate', () => {
  it('is not there when nothing is being restored', () => {
    const { wrapper } = mountGate();
    expect(wrapper.find('[data-testid="session-restore"]').exists()).toBe(false);
  });

  it('shows the loading splash (and no sign-in) while a stored session is verified', async () => {
    const { wrapper, state } = mountGate();
    state.begin();
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="session-restoring"]').exists()).toBe(true);
    expect(wrapper.find('[data-testid="error-state"]').exists()).toBe(false);
    expect(wrapper.text()).not.toMatch(/sign in/i);
  });

  it('shows the offline error with Retry when the server cannot be reached, and Retry restarts the restore', async () => {
    const retry = vi.fn(() => Promise.resolve());
    const restore: SessionRestore = {
      start: () => Promise.resolve(),
      retry,
      whenIdle: () => Promise.resolve(),
      settled: Promise.resolve(),
    };
    const { wrapper, state } = mountGate(restore);
    state.fail(new ApiClientError({ code: 'network', status: 0 }));
    await wrapper.vm.$nextTick();

    expect(wrapper.get('[data-testid="error-state"]').text()).toContain('You are offline');
    await wrapper.get('button').trigger('click');
    expect(retry).toHaveBeenCalledOnce();
  });

  it('goes away when the restore is over', async () => {
    const { wrapper, state } = mountGate();
    state.begin();
    await wrapper.vm.$nextTick();
    state.finish();
    await wrapper.vm.$nextTick();
    expect(wrapper.find('[data-testid="session-restore"]').exists()).toBe(false);
  });
});
