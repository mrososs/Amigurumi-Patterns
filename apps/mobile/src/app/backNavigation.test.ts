import { describe, expect, it } from 'vitest';
import {
  BACK_RULES,
  EXIT_WINDOW_MS,
  HOME_PATH,
  backRuleFor,
  createBackHandler,
  type BackDeps,
  type ReplaceDirection,
  type RestorePhase,
} from './backNavigation.ts';

interface World {
  path: string;
  phase: RestorePhase;
  onboardingSeen: boolean;
  overlay: boolean;
  temporaryUi: boolean;
  history: boolean;
  time: number;
}

function setup(start: Partial<World> = {}) {
  const world: World = {
    path: '/tabs/home',
    phase: 'ready',
    onboardingSeen: true,
    overlay: false,
    temporaryUi: false,
    history: false,
    time: 10_000,
    ...start,
  };
  const calls: string[] = [];
  const deps: BackDeps = {
    restorePhase: () => world.phase,
    currentPath: () => world.path,
    onboardingSeen: () => world.onboardingSeen,
    closeOverlay: () => {
      if (!world.overlay) return false;
      world.overlay = false;
      calls.push('closeOverlay');
      return true;
    },
    closeTemporaryUi: () => {
      if (!world.temporaryUi) return false;
      world.temporaryUi = false;
      calls.push('closeTemporaryUi');
      return true;
    },
    canGoBack: () => world.history,
    goBack: () => {
      calls.push('goBack');
    },
    replace: (path: string, direction: ReplaceDirection) => {
      calls.push(`replace ${path} ${direction}`);
    },
    showExitHint: () => {
      calls.push('hint');
    },
    exitApp: () => {
      calls.push('exit');
    },
    now: () => world.time,
  };
  return { world, calls, back: createBackHandler(deps) };
}

describe('1. overlays come first', () => {
  it('closes the open overlay and nothing else, on any screen', () => {
    for (const path of ['/tabs/home', '/pattern/1', '/tabs/explore', '/notebook/new']) {
      const { world, calls, back } = setup({
        path,
        overlay: true,
        temporaryUi: true,
        history: true,
      });
      expect(back()).toBe('overlay');
      expect(calls).toEqual(['closeOverlay']);
      expect(world.temporaryUi).toBe(true); // untouched until the overlay is gone
    }
  });

  it('a second press then closes the temporary UI, a third navigates', () => {
    const { calls, back } = setup({
      path: '/pattern/1',
      overlay: true,
      temporaryUi: true,
      history: true,
    });
    expect([back(), back(), back()]).toEqual(['overlay', 'temporary-ui', 'history']);
    expect(calls).toEqual(['closeOverlay', 'closeTemporaryUi', 'goBack']);
  });
});

describe('2. temporary UI before navigation', () => {
  it('closes it instead of navigating, and does not arm the exit hint on Home', () => {
    const { calls, back } = setup({ path: '/tabs/home', temporaryUi: true });
    expect(back()).toBe('temporary-ui');
    expect(calls).toEqual(['closeTemporaryUi']);
  });

  it('on a secondary tab it closes the UI first and only then goes Home', () => {
    const { calls, back } = setup({ path: '/tabs/explore', temporaryUi: true, history: true });
    expect([back(), back()]).toEqual(['temporary-ui', 'tab-home']);
    expect(calls).toEqual(['closeTemporaryUi', `replace ${HOME_PATH} root`]);
  });
});

describe('3. history back, so guards and view hooks run', () => {
  it.each([
    '/pattern/42',
    '/pattern/42/notes',
    '/library/notes',
    '/reminders',
    '/notifications',
    '/settings',
    '/profile/edit',
    '/notebook/new',
    '/notebook/7',
    '/notebook/7/edit',
    '/search',
    '/category/dolls',
    '/some/future/screen',
  ])('%s goes back through the router when there is history', (path) => {
    const { calls, back } = setup({ path, history: true });
    expect(back()).toBe('history');
    expect(calls).toEqual(['goBack']);
  });
});

describe('4. no history: the parent screen (a replace, so no entry is left behind)', () => {
  it.each([
    ['/pattern/42', '/tabs/home'],
    ['/pattern/42/notes', '/tabs/library'],
    ['/library/notes', '/tabs/library'],
    ['/reminders', '/tabs/library'],
    ['/notifications', '/tabs/home'],
    ['/settings', '/tabs/profile'],
    ['/profile/edit', '/tabs/profile'],
    ['/notebook/new', '/tabs/notes'],
    ['/notebook/7', '/tabs/notes'],
    ['/notebook/7/edit', '/tabs/notes'],
    ['/search', '/tabs/explore'],
    ['/category/dolls', '/tabs/explore'],
    ['/some/future/screen', '/tabs/home'],
  ])('%s -> %s', (path, parent) => {
    const { calls, back } = setup({ path, history: false });
    expect(back()).toBe('parent');
    expect(calls).toEqual([`replace ${parent} back`]);
  });

  it('ignores a trailing slash', () => {
    const { calls, back } = setup({ path: '/settings/', history: false });
    back();
    expect(calls).toEqual(['replace /tabs/profile back']);
  });
});

describe('5. the root of a secondary tab goes to Home', () => {
  it.each(['/tabs/explore', '/tabs/library', '/tabs/notes', '/tabs/profile'])(
    '%s -> Home with a replace, with or without history',
    (path) => {
      for (const history of [true, false]) {
        const { calls, back } = setup({ path, history });
        expect(back()).toBe('tab-home');
        expect(calls).toEqual([`replace ${HOME_PATH} root`]);
      }
    },
  );

  it('does not loop: from Home the next press is the exit rule', () => {
    const { world, calls, back } = setup({ path: '/tabs/library', history: true });
    expect(back()).toBe('tab-home');
    world.path = HOME_PATH;
    expect(back()).toBe('exit-hint');
    expect(calls).toEqual([`replace ${HOME_PATH} root`, 'hint']);
  });
});

describe('6. the root of the app: press twice within 2 seconds to exit', () => {
  it('shows the hint on the first press and exits on the second', () => {
    const { world, calls, back } = setup({ path: '/tabs/home', history: true });
    expect(back()).toBe('exit-hint');
    world.time += 1500;
    expect(back()).toBe('exit');
    expect(calls).toEqual(['hint', 'exit']);
  });

  it('a second press exactly at the limit still exits; one after it shows the hint again and does not exit', () => {
    const atLimit = setup();
    atLimit.back();
    atLimit.world.time += EXIT_WINDOW_MS;
    expect(atLimit.back()).toBe('exit');

    const late = setup();
    late.back();
    late.world.time += EXIT_WINDOW_MS + 1;
    expect(late.back()).toBe('exit-hint');
    expect(late.calls).toEqual(['hint', 'hint']);
    late.world.time += 500;
    expect(late.back()).toBe('exit'); // the re-armed window counts from the second hint
  });

  it('exits once: a press after exiting starts a new window', () => {
    const { calls, back } = setup();
    back();
    back();
    expect(back()).toBe('exit-hint');
    expect(calls).toEqual(['hint', 'exit', 'hint']);
  });

  it('closing an overlay in between does not count as the second press', () => {
    const { world, calls, back } = setup();
    back();
    world.overlay = true;
    expect(back()).toBe('overlay');
    expect(calls).toEqual(['hint', 'closeOverlay']);
    world.time += 100;
    expect(back()).toBe('exit'); // the window is still open: the overlay press is not an exit, the next one is
  });

  it('uses the configured window', () => {
    const world = { time: 0 };
    const calls: string[] = [];
    const back = createBackHandler(
      {
        restorePhase: () => 'ready',
        currentPath: () => HOME_PATH,
        onboardingSeen: () => true,
        closeOverlay: () => false,
        closeTemporaryUi: () => false,
        canGoBack: () => false,
        goBack: () => undefined,
        replace: () => undefined,
        showExitHint: () => calls.push('hint'),
        exitApp: () => calls.push('exit'),
        now: () => world.time,
      },
      { exitWindowMs: 500 },
    );
    back();
    world.time = 600;
    expect(back()).toBe('exit-hint');
  });

  it('the tab root /tabs counts as Home', () => {
    expect(setup({ path: '/tabs' }).back()).toBe('exit-hint');
    expect(setup({ path: '/tabs/' }).back()).toBe('exit-hint');
  });
});

describe('onboarding', () => {
  it('step 2 and 3 go to the previous step: history when there is one, else a replace', () => {
    const withHistory = setup({ path: '/onboarding/3', history: true });
    expect(withHistory.back()).toBe('history');
    expect(withHistory.calls).toEqual(['goBack']);

    const without = setup({ path: '/onboarding/3', history: false });
    expect(without.back()).toBe('parent');
    expect(without.calls).toEqual(['replace /onboarding/2 back']);

    const second = setup({ path: '/onboarding/2', history: false });
    second.back();
    expect(second.calls).toEqual(['replace /onboarding/1 back']);
  });

  it('step 1 is the root of the app, even if the history has something behind it', () => {
    const { world, calls, back } = setup({
      path: '/onboarding/1',
      history: true,
      onboardingSeen: false,
    });
    expect(back()).toBe('exit-hint');
    world.time += 800;
    expect(back()).toBe('exit');
    expect(calls).toEqual(['hint', 'exit']);
  });
});

describe('sign-in and the other auth screens', () => {
  it.each(['/auth/login', '/auth/register', '/auth/forgot', '/auth/reset', '/auth/verify-email'])(
    '%s goes back when there is history',
    (path) => {
      const { calls, back } = setup({ path, history: true });
      expect(back()).toBe('history');
      expect(calls).toEqual(['goBack']);
    },
  );

  it('goes to Home when nothing is behind (a deep link, or after sign-out)', () => {
    const { calls, back } = setup({ path: '/auth/login', history: false });
    expect(back()).toBe('parent');
    expect(calls).toEqual([`replace ${HOME_PATH} back`]);
  });

  it('is the root of the app when nothing is behind and onboarding is not done: double press, never a bounce to the splash', () => {
    const { world, calls, back } = setup({
      path: '/auth/register',
      history: false,
      onboardingSeen: false,
    });
    expect(back()).toBe('exit-hint');
    world.time += 400;
    expect(back()).toBe('exit');
    expect(calls).toEqual(['hint', 'exit']);
  });
});

describe('splash and session restore', () => {
  it('the splash does nothing: it never exits and never navigates', () => {
    for (const path of ['/splash', '/']) {
      const { calls, back } = setup({ path, history: true });
      expect([back(), back()]).toEqual(['ignored', 'ignored']);
      expect(calls).toEqual([]);
    }
  });

  it('while a stored session is being restored Back does nothing, on any screen, even with an overlay state', () => {
    for (const path of ['/tabs/home', '/splash', '/pattern/1', '/tabs/explore']) {
      const { calls, back } = setup({
        path,
        phase: 'restoring',
        history: true,
        overlay: true,
        temporaryUi: true,
      });
      expect(back()).toBe('ignored');
      expect(calls).toEqual([]);
    }
  });

  it('when the restore failed (error state with Retry) it is a plain exit confirmation', () => {
    const { world, calls, back } = setup({ phase: 'failed', path: '/pattern/1', history: true });
    expect(back()).toBe('exit-hint');
    world.time += 300;
    expect(back()).toBe('exit');
    expect(calls).toEqual(['hint', 'exit']);
  });

  it('Back works normally again once the restore is done', () => {
    const { world, calls, back } = setup({ phase: 'restoring', path: '/pattern/1', history: true });
    expect(back()).toBe('ignored');
    world.phase = 'ready';
    expect(back()).toBe('history');
    expect(calls).toEqual(['goBack']);
  });
});

describe('the route table', () => {
  it('every real route of the app has a rule that is not the unknown fallback by accident', async () => {
    const { routes } = await import('./router.ts');
    const paths: string[] = [];
    function collect(list: typeof routes, prefix: string): void {
      for (const route of list) {
        if (route.path.includes('pathMatch')) continue;
        const full = route.path.startsWith('/') ? route.path : `${prefix}/${route.path}`;
        const concrete = full
          .replace(/:step\(1\|2\|3\)/, '1')
          .replace(/:id/, 'x')
          .replace(/\/+$/, '');
        if (route.children) collect(route.children, full.replace(/\/+$/, ''));
        else if (!('redirect' in route && route.redirect)) paths.push(concrete || '/');
      }
    }
    collect(routes, '');
    expect(paths.length).toBeGreaterThan(15);
    const unmatched = paths.filter((path) => !BACK_RULES.some((entry) => entry.pattern.test(path)));
    expect(unmatched).toEqual([]);
    expect(backRuleFor('/auth/login').kind).toBe('auth');
  });
});

describe('the exit hint text', () => {
  it('is the agreed Arabic and English sentence', async () => {
    const { createAppI18n } = await import('@amigurumi/localization');
    expect(createAppI18n('ar').global.t('app.pressBackAgain')).toBe(
      'اضغط مرة أخرى للخروج من التطبيق',
    );
    expect(createAppI18n('en').global.t('app.pressBackAgain')).toBe('Press back again to exit');
  });
});
