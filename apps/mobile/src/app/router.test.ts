import { describe, expect, it } from 'vitest';
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router';
import { defineComponent, h } from 'vue';
import { navigationGuard, routes } from './router.ts';

const Blank = defineComponent({ render: () => h('div') });

/** The real route table, with lightweight components so no page (or Ionic) has to load. */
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

function routerWith(state: { signedIn: boolean; onboardingSeen: boolean }) {
  const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
  router.beforeEach((to) =>
    navigationGuard(to, { isSignedIn: state.signedIn }, { onboardingSeen: state.onboardingSeen }),
  );
  return router;
}

describe('route guard', () => {
  it('sends a signed-out reader from a protected route to sign-in with a redirect query', async () => {
    const router = routerWith({ signedIn: false, onboardingSeen: true });
    await router.push('/tabs/library');
    expect(router.currentRoute.value.path).toBe('/auth/login');
    expect(router.currentRoute.value.query.redirect).toBe('/tabs/library');
  });

  it('keeps the full target (path and query) in the redirect', async () => {
    const router = routerWith({ signedIn: false, onboardingSeen: true });
    await router.push('/notifications?from=bell');
    expect(router.currentRoute.value.query.redirect).toBe('/notifications?from=bell');
  });

  it('lets a signed-in reader through', async () => {
    const router = routerWith({ signedIn: true, onboardingSeen: true });
    await router.push('/tabs/profile');
    expect(router.currentRoute.value.path).toBe('/tabs/profile');
  });

  it('lets guests read public screens', async () => {
    const router = routerWith({ signedIn: false, onboardingSeen: true });
    for (const path of ['/tabs/home', '/tabs/explore', '/search?q=x', '/settings']) {
      await router.push(path);
      expect(router.currentRoute.value.fullPath).toBe(path);
    }
  });

  it('shows the splash to a first-time visitor but never blocks onboarding or sign-in', async () => {
    const router = routerWith({ signedIn: false, onboardingSeen: false });
    await router.push('/tabs/home');
    expect(router.currentRoute.value.path).toBe('/splash');
    await router.push('/onboarding/2');
    expect(router.currentRoute.value.path).toBe('/onboarding/2');
    await router.push('/auth/register');
    expect(router.currentRoute.value.path).toBe('/auth/register');
  });
});
