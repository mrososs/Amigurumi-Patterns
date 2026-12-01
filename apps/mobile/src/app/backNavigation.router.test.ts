/* eslint-disable vue/one-component-per-file -- tiny page stand-ins for a real router */
import { afterEach, describe, expect, it } from 'vitest';
import { defineComponent, h, nextTick } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import NotebookDialog from '../features/notebook/components/NotebookDialog.vue';
import { useLeaveGuard } from '../features/notebook/composables/useLeaveGuard.ts';
import { createBackHandler, type BackAction } from './backNavigation.ts';
import { clearBackClosables, closeTopBackClosable } from './backRegistry.ts';

/**
 * The real vue-router and the notebook editor's real leave guard (`useLeaveGuard`, the same `onBeforeRouteLeave` the editor
 * page uses) and its real confirmation dialog: pressing Back on a screen with unsaved changes must ask, not discard.
 */
function setup() {
  let guardApi: ReturnType<typeof useLeaveGuard> | null = null;
  let dirty = true;
  let hasHistory = true;

  const Editor = defineComponent({
    setup() {
      guardApi = useLeaveGuard(() => dirty);
      const guard = guardApi;
      return () =>
        h(NotebookDialog, { open: guard.open.value, title: 'Leave?', onClose: guard.stay });
    },
  });
  const Page = (name: string) => defineComponent({ render: () => h('div', name) });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/tabs/home', component: Page('home') },
      { path: '/notebook/:id', component: Page('detail') },
      { path: '/notebook/:id/edit', component: Editor },
    ],
  });
  const Host = defineComponent({ render: () => h(RouterView) });

  const exited: string[] = [];
  const back = createBackHandler({
    restorePhase: () => 'ready',
    currentPath: () => router.currentRoute.value.path,
    onboardingSeen: () => true,
    closeOverlay: () => false,
    closeTemporaryUi: () => closeTopBackClosable(),
    // A memory history does not report what is behind the current entry, so each test says whether anything is.
    canGoBack: () => hasHistory,
    goBack: () => {
      router.back();
    },
    replace: (path) => {
      void router.replace(path);
    },
    showExitHint: () => undefined,
    exitApp: () => {
      exited.push('exit');
    },
    now: () => 0,
  });
  return {
    router,
    Host,
    back,
    exited,
    guard: () => {
      if (!guardApi) throw new Error('editor not mounted');
      return guardApi;
    },
    setHistory: (value: boolean) => {
      hasHistory = value;
    },
    setDirty: (value: boolean) => {
      dirty = value;
    },
  };
}

let wrapper: VueWrapper | null = null;
afterEach(() => {
  wrapper?.unmount();
  wrapper = null;
  clearBackClosables();
});

async function press(back: () => BackAction): Promise<BackAction> {
  const action = back();
  await flushPromises();
  await nextTick();
  return action;
}

describe('Back on the notebook editor with unsaved changes', () => {
  it('asks first, keeps the changes on "stay", and leaves only on "leave"', async () => {
    const { router, Host, back, guard } = setup();
    await router.push('/tabs/home');
    await router.push('/notebook/7');
    await router.push('/notebook/7/edit');
    wrapper = mount(Host, { global: { plugins: [router] } });
    await router.isReady();
    await flushPromises();

    // 1st press: history back runs the route guard, which opens the dialog and waits.
    expect(await press(back)).toBe('history');
    expect(guard().open.value).toBe(true);
    expect(router.currentRoute.value.path).toBe('/notebook/7/edit');
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(true);

    // 2nd press while the dialog is open: it closes the dialog ("stay"); nothing is discarded, nothing navigates.
    expect(await press(back)).toBe('temporary-ui');
    expect(guard().open.value).toBe(false);
    expect(router.currentRoute.value.path).toBe('/notebook/7/edit');

    // Asking again works, and answering "leave" lets the navigation through.
    expect(await press(back)).toBe('history');
    expect(guard().open.value).toBe(true);
    guard().leave();
    await flushPromises();
    expect(router.currentRoute.value.path).toBe('/notebook/7');
  });

  it('without unsaved changes Back goes straight back', async () => {
    const { router, Host, back, setDirty, guard } = setup();
    await router.push('/tabs/home');
    await router.push('/notebook/7/edit');
    wrapper = mount(Host, { global: { plugins: [router] } });
    await router.isReady();
    await flushPromises();
    setDirty(false);

    expect(await press(back)).toBe('history');
    expect(guard().open.value).toBe(false);
    expect(router.currentRoute.value.path).toBe('/tabs/home');
  });

  it('opened directly (no history) it goes to the notebook list through the same guard', async () => {
    const { router, Host, back, guard, setHistory } = setup();
    setHistory(false); // a deep link: this is the first entry
    await router.push('/notebook/7/edit');
    wrapper = mount(Host, { global: { plugins: [router] } });
    await router.isReady();
    await flushPromises();

    expect(await press(back)).toBe('parent');
    expect(guard().open.value).toBe(true); // the replace to the parent hit the leave guard too
    expect(router.currentRoute.value.path).toBe('/notebook/7/edit');
  });

  it('Back never exits the app from the editor', async () => {
    const { router, Host, back, exited } = setup();
    await router.push('/notebook/7/edit');
    wrapper = mount(Host, { global: { plugins: [router] } });
    await router.isReady();
    await flushPromises();
    await press(back);
    await press(back);
    await press(back);
    expect(exited).toEqual([]);
  });
});

describe('Back on a dialog that must be answered', () => {
  it('is used up by the dialog: nothing closes, nothing navigates', async () => {
    const Dialog = defineComponent({
      render: () => h(NotebookDialog, { open: true, title: 'Choose', dismissable: false }),
    });
    const wrapper2 = mount(Dialog);
    await nextTick();
    expect(closeTopBackClosable()).toBe(true);
    expect(wrapper2.find('[role="alertdialog"]').exists()).toBe(true);
    wrapper2.unmount();
    expect(closeTopBackClosable()).toBe(false);
  });
});
