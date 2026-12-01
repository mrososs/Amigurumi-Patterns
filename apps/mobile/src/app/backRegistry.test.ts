import { afterEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { useBackClosable } from '../shared/components/useBackClosable.ts';
import {
  backClosableCount,
  clearBackClosables,
  closeTopBackClosable,
  registerBackClosable,
} from './backRegistry.ts';

afterEach(() => {
  clearBackClosables();
});

describe('registry', () => {
  it('asks the newest closable first and stops at the first one that used the press', () => {
    const order: string[] = [];
    registerBackClosable(() => {
      order.push('old');
      return true;
    });
    registerBackClosable(() => {
      order.push('declines');
      return false;
    });
    registerBackClosable(() => {
      order.push('new');
      return true;
    });
    expect(closeTopBackClosable()).toBe(true);
    expect(order).toEqual(['new']);
  });

  it('falls through a closable that declines', () => {
    const order: string[] = [];
    registerBackClosable(() => {
      order.push('old');
      return true;
    });
    registerBackClosable(() => {
      order.push('declines');
      return false;
    });
    expect(closeTopBackClosable()).toBe(true);
    expect(order).toEqual(['declines', 'old']);
  });

  it('unregister is idempotent and returns false when nothing is registered', () => {
    const off = registerBackClosable(() => true);
    off();
    off();
    expect(backClosableCount()).toBe(0);
    expect(closeTopBackClosable()).toBe(false);
  });
});

describe('useBackClosable', () => {
  function host(open: { value: boolean }, close: () => void) {
    return defineComponent({
      setup() {
        useBackClosable(() => open.value, close);
        return () => h('div');
      },
    });
  }

  it('is registered only while open, and closes through the callback', async () => {
    const open = ref(false);
    const close = vi.fn(() => {
      open.value = false;
    });
    const wrapper = mount(host(open, close));
    expect(backClosableCount()).toBe(0);

    open.value = true;
    await nextTick();
    expect(backClosableCount()).toBe(1);
    expect(closeTopBackClosable()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);

    await nextTick();
    expect(backClosableCount()).toBe(0);
    expect(closeTopBackClosable()).toBe(false);
    wrapper.unmount();
  });

  it('an open item that cannot be closed still uses the press (Back does not leave a forced choice)', async () => {
    const open = ref(true);
    const wrapper = mount(host(open, () => undefined));
    await nextTick();
    expect(closeTopBackClosable()).toBe(true);
    expect(open.value).toBe(true);
    wrapper.unmount();
  });

  it('unregisters when the component unmounts, and never registers twice for one component', async () => {
    const open = ref(true);
    const wrapper = mount(host(open, () => undefined));
    await nextTick();
    open.value = false;
    open.value = true;
    await nextTick();
    expect(backClosableCount()).toBe(1);
    wrapper.unmount();
    expect(backClosableCount()).toBe(0);
  });
});
