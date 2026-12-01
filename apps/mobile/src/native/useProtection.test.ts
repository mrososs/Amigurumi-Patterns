/* eslint-disable vue/one-component-per-file -- small throw-away components per test */
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick, ref } from 'vue';
import { mount } from '@vue/test-utils';
import { createContentProtection, type ContentProtection } from './contentProtection.ts';
import { setNativeServices } from './index.ts';
import { useProtectedScope, useProtectionGate } from './useProtection.ts';

let service: ContentProtection | null = null;
afterEach(() => {
  service?.dispose();
  service = null;
  setNativeServices(null);
});

function webService(): ContentProtection {
  service = createContentProtection({ native: false, platform: 'web' });
  setNativeServices({ contentProtection: service });
  return service;
}

describe('useProtectedScope', () => {
  it('holds a scope while the component lives and releases it on unmount', () => {
    const svc = webService();
    const Overlay = defineComponent({
      setup() {
        useProtectedScope('image-viewer');
        return () => h('div');
      },
    });
    const wrapper = mount(Overlay);
    expect(svc.state.value.count).toBe(1);
    expect(svc.state.value.owners[0]).toMatch(/^image-viewer#/);
    wrapper.unmount();
    expect(svc.state.value.count).toBe(0);
  });

  it('follows `active` (open and close), acquiring and releasing exactly once per change', async () => {
    const svc = webService();
    const open = ref(false);
    const Sheet = defineComponent({
      setup() {
        useProtectedScope('sheet', open);
        return () => h('div');
      },
    });
    const wrapper = mount(Sheet);
    expect(svc.state.value.count).toBe(0);
    open.value = true;
    await nextTick();
    expect(svc.state.value.count).toBe(1);
    open.value = true;
    await nextTick();
    expect(svc.state.value.count).toBe(1);
    open.value = false;
    await nextTick();
    expect(svc.state.value.count).toBe(0);
    open.value = true;
    await nextTick();
    wrapper.unmount();
    expect(svc.state.value.count).toBe(0);
  });

  it('gives every component instance its own reference, so one closing never drops another', () => {
    const svc = webService();
    const a = ref(true);
    const b = ref(true);
    const Overlay = defineComponent({
      props: { active: { type: Object, required: true } },
      setup(props) {
        useProtectedScope('overlay', () => (props.active as { value: boolean }).value);
        return () => h('div');
      },
    });
    const first = mount(Overlay, { props: { active: a } });
    const second = mount(Overlay, { props: { active: b } });
    expect(svc.state.value.count).toBe(2);
    first.unmount();
    expect(svc.state.value.count).toBe(1);
    second.unmount();
    expect(svc.state.value.count).toBe(0);
  });
});

describe('useProtectionGate', () => {
  it('on the web allows content (honestly unenforced), never "enforced"', () => {
    const svc = webService();
    const lease = svc.acquire('route');
    const captured: ReturnType<typeof useProtectionGate>[] = [];
    mount(
      defineComponent({
        setup() {
          captured.push(useProtectionGate());
          return () => h('div');
        },
      }),
    );
    const g = captured[0];
    if (!g) throw new Error('gate not created');
    expect(g.allowed.value).toBe(true);
    expect(g.webOnly.value).toBe(true);
    expect(g.enforced.value).toBe(false);
    expect(g.blocked.value).toBe(false);
    lease();
    expect(g.allowed.value).toBe(false);
    expect(g.checking.value).toBe(true);
  });
});
