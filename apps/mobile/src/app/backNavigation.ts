/**
 * What the Android hardware Back button does, as plain logic with no Ionic, Capacitor or DOM in it. Everything it touches
 * is passed in (`BackDeps`), so every rule is unit-tested with fakes. The native wiring is `androidBack.ts`.
 *
 * Order of precedence for ONE press (the first rule that applies wins; the rest is not looked at):
 *  0. the start-up session restore is running            -> ignored (the app is covered by the splash)
 *  1. an overlay is open (modal, sheet, alert, popover)  -> close the topmost one
 *  2. temporary UI is open (selection toolbar, search marks, search text, in-app dialog) -> close the topmost one
 *  3. the route's rule (`BACK_RULES`, the ONE route table):
 *       - history exists                                  -> go back, so route guards and `ionViewWillLeave` run
 *       - no history (deep link, restored state)          -> replace with the route's parent
 *       - root of a secondary tab                         -> replace with Home
 *       - root of the app (Home, first onboarding step)   -> first press shows a hint, a second one within the window exits
 */

export type BackAction =
  'ignored' | 'overlay' | 'temporary-ui' | 'history' | 'parent' | 'tab-home' | 'exit-hint' | 'exit';

export type RestorePhase = 'ready' | 'restoring' | 'failed';
export type ReplaceDirection = 'root' | 'back';

/** The route to show when there is nothing behind the current one. */
export const HOME_PATH = '/tabs/home';

/** How long the "press back again" hint stays armed. */
export const EXIT_WINDOW_MS = 2000;

type BackRule =
  /** Does nothing (splash: it leaves on its own). */
  | { kind: 'ignore' }
  /** The root of the app: double press to exit. */
  | { kind: 'root' }
  /** The root of a secondary tab: goes to Home. */
  | { kind: 'tab-root' }
  /** Sign-in and friends: history back, else Home (or the double press before onboarding is done). */
  | { kind: 'auth' }
  /** Onboarding: previous step. Step 1 is the root of the app. */
  | { kind: 'onboarding' }
  /** Any other screen: history back, else `parent`. */
  | { kind: 'stack'; parent: string };

/**
 * The ONLY place that knows where each screen goes "up" to. Order matters: first match wins. Patterns match the route
 * path (no query string). Keep in step with the table in `router.ts` and docs/development/ANDROID-BACK-BUTTON.md.
 */
export const BACK_RULES: readonly { pattern: RegExp; rule: BackRule }[] = [
  { pattern: /^\/$/, rule: { kind: 'ignore' } },
  { pattern: /^\/splash$/, rule: { kind: 'ignore' } },
  { pattern: /^\/onboarding\/[123]$/, rule: { kind: 'onboarding' } },
  { pattern: /^\/auth\/(login|register|forgot|reset|verify-email)$/, rule: { kind: 'auth' } },
  { pattern: /^\/tabs(\/home)?$/, rule: { kind: 'root' } },
  { pattern: /^\/tabs\/(explore|library|notes|profile)$/, rule: { kind: 'tab-root' } },
  { pattern: /^\/pattern\/[^/]+\/notes$/, rule: { kind: 'stack', parent: '/tabs/library' } },
  { pattern: /^\/pattern\/[^/]+$/, rule: { kind: 'stack', parent: HOME_PATH } },
  { pattern: /^\/library\/notes$/, rule: { kind: 'stack', parent: '/tabs/library' } },
  { pattern: /^\/reminders$/, rule: { kind: 'stack', parent: '/tabs/library' } },
  { pattern: /^\/notifications$/, rule: { kind: 'stack', parent: HOME_PATH } },
  { pattern: /^\/settings$/, rule: { kind: 'stack', parent: '/tabs/profile' } },
  { pattern: /^\/profile\/edit$/, rule: { kind: 'stack', parent: '/tabs/profile' } },
  { pattern: /^\/notebook\/new$/, rule: { kind: 'stack', parent: '/tabs/notes' } },
  { pattern: /^\/notebook\/[^/]+\/edit$/, rule: { kind: 'stack', parent: '/tabs/notes' } },
  { pattern: /^\/notebook\/[^/]+$/, rule: { kind: 'stack', parent: '/tabs/notes' } },
  { pattern: /^\/search$/, rule: { kind: 'stack', parent: '/tabs/explore' } },
  { pattern: /^\/category\/[^/]+$/, rule: { kind: 'stack', parent: '/tabs/explore' } },
];

/** A screen that is not in the table (a future route): history back, else Home. */
const UNKNOWN_RULE: BackRule = { kind: 'stack', parent: HOME_PATH };

/** The rule for a route path. Trailing slashes are ignored. */
export function backRuleFor(path: string): BackRule {
  const clean = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return BACK_RULES.find((entry) => entry.pattern.test(clean))?.rule ?? UNKNOWN_RULE;
}

/** The previous onboarding step (`/onboarding/2` -> `/onboarding/1`), or null on step 1. */
function previousOnboardingStep(path: string): string | null {
  const step = Number(path.replace(/\/+$/, '').split('/').pop());
  return step === 2 || step === 3 ? `/onboarding/${step - 1}` : null;
}

export interface BackDeps {
  restorePhase(): RestorePhase;
  /** The current route path (no query), e.g. `/pattern/42`. */
  currentPath(): string;
  /** Whether onboarding is done: before that, Home is not reachable (the sign-in guard sends the reader to the splash). */
  onboardingSeen(): boolean;
  /** Closes the topmost overlay. True when there was one (even one that cannot be dismissed), so the press is used up. */
  closeOverlay(): boolean;
  /** Closes the topmost temporary UI. True when there was one. */
  closeTemporaryUi(): boolean;
  /** Whether there is a previous page in this app (the Ionic router's own answer). */
  canGoBack(): boolean;
  /** Back through the router: guards and view lifecycle hooks run. */
  goBack(): void;
  replace(path: string, direction: ReplaceDirection): void;
  showExitHint(): void;
  exitApp(): void;
  now(): number;
}

export interface BackOptions {
  exitWindowMs?: number;
}

/** Creates the Back handler. It keeps one piece of state: when the exit hint was last shown. */
export function createBackHandler(deps: BackDeps, options: BackOptions = {}): () => BackAction {
  const windowMs = options.exitWindowMs ?? EXIT_WINDOW_MS;
  let hintAt: number | null = null;

  /** First call arms the hint; a second one inside the window exits; one after the window arms it again. */
  function confirmExit(): BackAction {
    const now = deps.now();
    if (hintAt !== null && now - hintAt <= windowMs) {
      hintAt = null;
      deps.exitApp();
      return 'exit';
    }
    hintAt = now;
    deps.showExitHint();
    return 'exit-hint';
  }

  /** History back when there is a page behind, otherwise the parent (a replace, so no history entry is left behind). */
  function backOr(parent: string): BackAction {
    if (deps.canGoBack()) {
      deps.goBack();
      return 'history';
    }
    deps.replace(parent, 'back');
    return 'parent';
  }

  return function handleBack(): BackAction {
    const phase = deps.restorePhase();
    if (phase === 'restoring') return 'ignored';
    // The restore failed: the app is covered by its error state, nothing behind it is reachable. Plain exit confirmation.
    if (phase === 'failed') return confirmExit();

    if (deps.closeOverlay()) return 'overlay';
    if (deps.closeTemporaryUi()) return 'temporary-ui';

    const path = deps.currentPath();
    const rule = backRuleFor(path);
    switch (rule.kind) {
      case 'ignore':
        return 'ignored';
      case 'root':
        return confirmExit();
      case 'tab-root':
        deps.replace(HOME_PATH, 'root');
        return 'tab-home';
      case 'onboarding': {
        const previous = previousOnboardingStep(path);
        return previous === null ? confirmExit() : backOr(previous);
      }
      case 'auth':
        // Nothing behind and onboarding not done: Home would bounce to the splash, so this is the root of the app.
        return deps.canGoBack() || deps.onboardingSeen() ? backOr(HOME_PATH) : confirmExit();
      case 'stack':
        return backOr(rule.parent);
    }
  };
}
