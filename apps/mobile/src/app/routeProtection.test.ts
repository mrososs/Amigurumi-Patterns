import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent, h } from 'vue';
import { createMemoryHistory, createRouter, type RouteRecordRaw } from 'vue-router';
import {
  createContentProtection,
  type ContentProtection,
  type ContentProtectionPlugin,
  type NativeProtectionReport,
} from '../native/contentProtection.ts';
import { navigationGuard, routes } from './router.ts';
import { installRouteProtection, isProtectedRoute } from './routeProtection.ts';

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

/** The Capacitor bridge, faked: a window with a secure flag and a log of every flag change. */
function fakeWindow(latencyMs = 0) {
  let secure = false;
  const log: string[] = [];
  const later = <T>(value: T) =>
    new Promise<T>((resolve) => {
      setTimeout(() => {
        resolve(value);
      }, latencyMs);
    });
  const report = (): NativeProtectionReport => ({
    secure,
    sdkInt: 34,
    desired: secure,
    recentsApi: true,
  });
  const plugin: ContentProtectionPlugin = {
    async enable() {
      await later(null);
      secure = true;
      log.push('on');
      return report();
    },
    async disable() {
      await later(null);
      secure = false;
      log.push('off');
      return report();
    },
    getState: () => later(report()),
  };
  return {
    plugin,
    log,
    get secure() {
      return secure;
    },
  };
}

interface Setup {
  signedIn?: boolean;
}

let service: ContentProtection | null = null;
let stop: (() => void) | null = null;

function setup(options: Setup = {}) {
  const win = fakeWindow(2);
  service = createContentProtection({
    native: true,
    platform: 'android',
    plugin: win.plugin,
    disableDelayMs: 30,
  });
  const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
  router.beforeEach((to) =>
    navigationGuard(to, { isSignedIn: options.signedIn ?? true }, { onboardingSeen: true }),
  );
  stop = installRouteProtection(router, service);
  /** What the window looked like at the moment each route was entered (a guard that runs after ours). */
  const secureWhenEntering: Record<string, boolean> = {};
  router.beforeResolve((to) => {
    secureWhenEntering[to.fullPath] = win.secure;
  });
  return { win, router, svc: service, secureWhenEntering };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  stop?.();
  stop = null;
  service?.dispose();
  service = null;
  vi.useRealTimers();
});

/** Navigate and let the debounced native release run. */
async function go(router: ReturnType<typeof setup>['router'], path: string): Promise<void> {
  const pushed = router.push(path);
  await vi.advanceTimersByTimeAsync(10);
  await pushed;
}
async function settle(): Promise<void> {
  await vi.advanceTimersByTimeAsync(200);
}

const P1 = '/pattern/0197a1f0-0000-7000-8000-0000000007d1';

describe('which routes are protected (the table)', () => {
  function flat(list: RouteRecordRaw[], prefix = ''): { path: string; protect: boolean }[] {
    return list.flatMap((r) => {
      const path = r.path.startsWith('/') ? r.path : `${prefix}/${r.path}`;
      const here = r.meta?.protectContent === true;
      return [
        ...(r.redirect ? [] : [{ path, protect: here }]),
        ...flat(r.children ?? [], path.replace(/\/$/, '')),
      ];
    });
  }

  it('protects exactly the reader, the per-pattern notes and My Notes', () => {
    const table = flat(routes);
    expect(table.filter((r) => r.protect).map((r) => r.path)).toEqual([
      '/pattern/:id',
      '/pattern/:id/notes',
      '/library/notes',
    ]);
  });

  it('leaves Home, Explore, Search, Categories, Profile, Settings and the Library tab unprotected', () => {
    const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
    for (const path of [
      '/tabs/home',
      '/tabs/explore',
      '/tabs/library',
      '/tabs/profile',
      '/search?q=x',
      '/category/abc',
      '/settings',
      '/reminders',
      '/notifications',
      '/profile/edit',
    ]) {
      expect(isProtectedRoute(router.resolve(path)), path).toBe(false);
    }
    for (const path of [P1, `${P1}/notes`, '/library/notes']) {
      expect(isProtectedRoute(router.resolve(path)), path).toBe(true);
    }
  });
});

describe('route guard sequence', () => {
  it('has the flag on BEFORE a protected route is entered and clears it after leaving', async () => {
    const { win, router, svc, secureWhenEntering } = setup();
    await go(router, '/tabs/home');
    expect(win.secure).toBe(false);
    expect(secureWhenEntering['/tabs/home']).toBe(false);

    await go(router, P1);
    expect(secureWhenEntering[P1]).toBe(true);
    expect(svc.state.value.status).toBe('native-enforced');
    expect(svc.state.value.owners).toEqual(['route']);

    await go(router, '/tabs/home');
    expect(svc.state.value.count).toBe(0);
    await settle();
    expect(win.secure).toBe(false);
    expect(win.log).toEqual(['on', 'off']);
  });

  it('never drops between protected routes (reader, notes, My Notes) and clears once at the end', async () => {
    const { win, router, secureWhenEntering } = setup();
    await go(router, P1);
    await go(router, `${P1}/notes`);
    await go(router, '/library/notes');
    await go(router, P1);
    await settle();
    expect(secureWhenEntering[`${P1}/notes`]).toBe(true);
    expect(secureWhenEntering['/library/notes']).toBe(true);
    expect(win.log).toEqual(['on']);
    await go(router, '/tabs/explore');
    await settle();
    expect(win.log).toEqual(['on', 'off']);
  });

  it('does not leak and does not drop across many protected/unprotected navigations', async () => {
    const { win, router, svc, secureWhenEntering } = setup();
    const unprotected = ['/tabs/home', '/tabs/explore', '/settings', '/search?q=a'];
    for (let i = 0; i < 60; i += 1) {
      const target = unprotected[i % unprotected.length] ?? '/tabs/home';
      await go(router, P1);
      expect(win.secure).toBe(true);
      expect(secureWhenEntering[P1]).toBe(true);
      await go(router, `${target}?n=${i}`);
      await settle();
      expect(win.secure).toBe(false);
      expect(svc.state.value.count).toBe(0);
    }
    expect(win.log.filter((l) => l === 'on')).toHaveLength(60);
    expect(win.log.filter((l) => l === 'off')).toHaveLength(60);
  });

  it('survives rapid navigation without waiting, ending in the right state', async () => {
    const { win, router, svc } = setup();
    await go(router, '/tabs/home');
    // A burst: each push supersedes the one before.
    const burst = [
      router.push(P1),
      router.push('/tabs/explore'),
      router.push(`${P1}/notes`),
      router.push('/settings'),
      router.push('/library/notes'),
      router.push('/tabs/home?x=1'),
    ];
    await vi.advanceTimersByTimeAsync(50);
    await Promise.all(burst);
    await settle();
    expect(router.currentRoute.value.fullPath).toBe('/tabs/home?x=1');
    expect(svc.state.value.count).toBe(0);
    expect(win.secure).toBe(false);

    const second = [router.push('/tabs/explore'), router.push(P1)];
    await vi.advanceTimersByTimeAsync(50);
    await Promise.all(second);
    await settle();
    expect(router.currentRoute.value.fullPath).toBe(P1);
    expect(svc.state.value).toMatchObject({ count: 1, status: 'native-enforced' });
    expect(win.secure).toBe(true);
  });

  it('releases the scope when a navigation to a protected route is aborted by a later guard', async () => {
    const { win, router, svc } = setup();
    router.beforeEach((to) => (to.query.abort === '1' ? false : true));
    await go(router, '/tabs/home');
    await go(router, `${P1}?abort=1`);
    await settle();
    expect(router.currentRoute.value.path).toBe('/tabs/home');
    expect(svc.state.value.count).toBe(0);
    expect(win.secure).toBe(false);

    // ...and keeps the scope of the protected route we are actually on when an aborted navigation starts elsewhere.
    await go(router, P1);
    await go(router, `/library/notes?abort=1`);
    await settle();
    expect(router.currentRoute.value.path).toBe(P1);
    expect(svc.state.value.count).toBe(1);
    expect(win.secure).toBe(true);
  });

  it('follows a redirect: a signed-out reader sent to sign-in from a protected route never enables it', async () => {
    const { win, router, svc } = setup({ signedIn: false });
    await go(router, '/tabs/home');
    await go(router, `${P1}/notes`);
    await settle();
    expect(router.currentRoute.value.path).toBe('/auth/login');
    expect(win.log).toEqual([]);
    expect(svc.state.value.count).toBe(0);
  });

  it('follows a redirect issued by a later guard from a protected route to an unprotected one', async () => {
    const { win, router, svc } = setup();
    router.beforeEach((to) => (to.query.bounce === '1' ? '/tabs/home' : true));
    await go(router, `${P1}?bounce=1`);
    await settle();
    expect(router.currentRoute.value.path).toBe('/tabs/home');
    expect(svc.state.value.count).toBe(0);
    expect(win.secure).toBe(false);
  });

  it('keeps a failed native protection visible to the page instead of blocking navigation', async () => {
    const win = fakeWindow(2);
    win.plugin.enable = () => Promise.reject(new Error('plugin-unavailable'));
    service = createContentProtection({
      native: true,
      platform: 'android',
      plugin: win.plugin,
      disableDelayMs: 30,
    });
    const router = createRouter({ history: createMemoryHistory(), routes: stubbed(routes) });
    stop = installRouteProtection(router, service);
    await go(router, P1);
    expect(router.currentRoute.value.path).toBe(P1);
    expect(service.state.value.status).toBe('native-failed');
  });
});
