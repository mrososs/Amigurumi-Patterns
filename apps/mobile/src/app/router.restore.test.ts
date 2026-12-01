import { describe, expect, it } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router';
import { fakeUser } from '../shared/components/testing.ts';
import { usePreferencesStore } from '../stores/preferences.ts';
import { useSessionStore } from '../stores/session.ts';
import { installNavigationGuard, routes } from './router.ts';

const Blank = defineComponent({ render: () => h('div') });
function stubbed(list: RouteRecordRaw[]): RouteRecordRaw[] {
  return list.map((route) =>
    'redirect' in route && route.redirect
      ? route
      : ({
          ...route,
          component: Blank,
          ...(route.children ? { children: stubbed(route.children) } : {}),
        } as RouteRecordRaw),
  );
}

function setup() {
  setActivePinia(createPinia());
  usePreferencesStore().markOnboardingSeen();
  let release: () => void = () => undefined;
  const whenSessionKnown = new Promise<void>((resolve) => {
    release = resolve;
  });
  const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
  installNavigationGuard(router, { whenSessionKnown });
  return { router, release, session: useSessionStore() };
}

describe('the first navigation waits for the session restore', () => {
  it('a protected screen is NOT sent to sign-in while a stored session is being restored; it opens once signed in', async () => {
    const { router, release, session } = setup();
    let finished = false;
    const navigating = router.push('/tabs/library').then(() => {
      finished = true;
    });
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(finished).toBe(false);
    expect(router.currentRoute.value.path).not.toBe('/auth/login');

    session.setUser(fakeUser); // the restore found the reader
    release();
    await navigating;
    expect(router.currentRoute.value.path).toBe('/tabs/library');
  });

  it('goes to sign-in once the restore says the reader is signed out', async () => {
    const { router, release } = setup();
    const navigating = router.push('/tabs/library');
    release(); // nothing stored, or the stored token was rejected
    await navigating;
    expect(router.currentRoute.value.path).toBe('/auth/login');
    expect(router.currentRoute.value.query.redirect).toBe('/tabs/library');
  });

  it('does not wait at all when there is nothing to restore', async () => {
    setActivePinia(createPinia());
    usePreferencesStore().markOnboardingSeen();
    const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
    installNavigationGuard(router);
    await router.push('/tabs/home');
    expect(router.currentRoute.value.path).toBe('/tabs/home');
  });
});
