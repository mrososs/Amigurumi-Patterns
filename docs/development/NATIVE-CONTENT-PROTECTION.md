# Native content protection (Android `FLAG_SECURE`)

Status: **implemented in source, NOT verified on a device.** Every row of the verification checklist below is `NOT RUN`.
Nothing here may be described as working until someone has run the checklist on a real Android device (the Playwright
tests and the unit tests do not count: they use a fake of the native bridge).

## The requirement

Readers must not be able to take screenshots, or have screen recordings capture, pattern instructions inside the Android
app. It is enforced by the operating system through `WindowManager.LayoutParams.FLAG_SECURE`, set by a small Capacitor
plugin and driven by a route-aware TypeScript service. There is **no JavaScript-only simulation**.

All patterns are protected in the initial release. The backend `protected` flag is still read (display and analytics) but
is **not** consulted for the decision. (The comment on `protected` in `packages/contracts/src/pattern.ts` still says the
app enables protection only when it is true; that comment is outdated and belongs to a `contract:` PR.)

## Why the web cannot do this

A browser has no API that stops an operating-system screenshot, a screen recording, or a task-switcher thumbnail. No CSS
(`user-select: none`, `pointer-events`), JavaScript handler (`contextmenu`, `copy`, key listeners for Print Screen), canvas
trick or overlay can prevent it, and any code claiming to is a deterrent at best and misleading at worst. So:

- On the web the service reports `web-unsupported`; the page shows the content with an honest notice ("Screenshot
  protection works in the Android app only. In a browser this page cannot stop screenshots.", Arabic equivalent).
- The reader still blocks `copy`, `cut`, `dragstart` and the context menu **on article text** as a deterrent (never in the
  user's own note fields). This is labelled nowhere as protection.
- The "screenshots are disabled" sentence is shown **only** when the native flag was confirmed.

## Architecture

```
router.ts  meta.protectContent  ──►  routeProtection.ts (beforeEach awaits acquire('route'); afterEach reconciles)
                                              │
ReaderPage / sheets / overlays ──► useProtectedScope(owner, active) ──►  ContentProtection service (contentProtection.ts)
                                                                              │  ref-counted scopes, debounce, fail closed
                                                                              ▼
                                                      registerPlugin('ContentProtection')  (contentProtectionPlugin.ts)
                                                                              │  Capacitor bridge
                                                                              ▼
                                  ContentProtectionPlugin.java  ──►  window.setFlags(FLAG_SECURE) (+ setRecentsScreenshotEnabled on API 33+)
```

| Piece                                                      | Role                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile/native/android/ContentProtectionPlugin.java`  | `enable()`, `disable()`, `getState()`. Applies the flag on the UI thread. Remembers the wanted state in a static field and re-applies it in `load`, `handleOnStart`, `handleOnResume` (flags are lost on activity recreation). `getState()` reads `(window.attributes.flags & FLAG_SECURE) != 0` and `Build.VERSION.SDK_INT`, never a remembered value. |
| `apps/mobile/scripts/android-prepare.mjs`                  | Idempotent, dependency-free. After `cap add android`, copies the plugin into `android/app/src/main/java/<appId path>/` and patches `MainActivity` to `registerPlugin(ContentProtectionPlugin.class)` before `super.onCreate`.                                                                                                                           |
| `src/native/contentProtection.ts`                          | The service (below). Pure TypeScript, tested with a fake bridge.                                                                                                                                                                                                                                                                                        |
| `src/native/contentProtectionPlugin.ts`                    | `registerPlugin` and the report type, with validation of what the bridge returns.                                                                                                                                                                                                                                                                       |
| `src/native/useProtection.ts`                              | `useProtectedScope(owner, active)` for overlays; `useProtectionGate()` for screens that withhold content.                                                                                                                                                                                                                                               |
| `src/app/routeProtection.ts`                               | The router integration.                                                                                                                                                                                                                                                                                                                                 |
| `features/reader/composables/useContentProtection.ts` etc. | Reader wiring: gating of the article, the one-time notice, `usePageProtectionScope`, the article clipboard guard.                                                                                                                                                                                                                                       |

### The service

- `acquire(owner)` returns a release function (idempotent) with a `ready` promise. The same owner twice is **one**
  reference (released when all its leases are released); the count can never go negative.
- The native `enable()` runs only on the 0 to 1 transition and `disable()` only on 1 to 0, after a short debounce
  (`disableDelayMs`, 60 ms), so moving between two protected routes, or opening and closing a sheet inside one, never
  touches the flag.
- After every `enable()` the service calls `getState()` and trusts only what the window reports.
- Reactive `state`: `status` is one of `native-enforced`, `native-failed`, `web-unsupported`, `idle`, plus `count`,
  `owners`, the last native report and the last error.
- **Fail closed:** if the plugin rejects, times out (4 s), answers with something malformed, or `getState()` does not show
  the flag set, the status is `native-failed` and screens withhold protected content (skeleton while `idle` with a scope
  held, an error with Retry on `native-failed`). `retry()` tries again.
- **Re-assert:** on `visibilitychange` (to visible), window `focus` and `pageshow` the service re-reads the flag and sets
  it again if it was lost; it also clears a flag that is still on when nothing protected is open (never stuck on).

### Route integration

`meta.protectContent: true` on a route record. `installRouteProtection` (registered after the sign-in guard):

1. `beforeEach` to a protected route: `acquire('route')` and **await** the native confirmation, so the flag is on before
   the destination is painted. It never blocks navigation: if native fails the page shows its own fail-closed state.
2. `afterEach` / `onError`: keep exactly one lease when the **current** route is protected, none otherwise. A navigation
   that was superseded by a newer one is ignored (the newer one settles things), so rapid navigation, failed navigations
   and redirects cannot leak or drop a scope. Between two protected routes the new lease exists before the old one goes.
3. The page being left is still visible while it slides out, so protected pages also hold a page scope that is released in
   `ionViewDidLeave` (`usePageProtectionScope`), after it is no longer visible.

Overlays that show instructions outside the route (bottom sheets: contents and search, note editor, voice sheet; any
future full-screen image viewer) use `useProtectedScope(owner, active)`; `BottomSheet` has a `protectContent` prop. Acquiring
again inside a protected route is harmless (reference counted) and is done for robustness.

## Route table

| Route                                                      | Protected | Why                                         |
| ---------------------------------------------------------- | --------- | ------------------------------------------- |
| `/pattern/:id` (reader, contents, search, voice, overlays) | yes       | Pattern instructions                        |
| `/pattern/:id/notes`                                       | yes       | Quotes of pattern text                      |
| `/library/notes` (My Notes)                                | yes       | Quotes of pattern text                      |
| `/tabs/home`, `/tabs/explore`, `/category/:id`, `/search`  | no        | Cards and covers only                       |
| `/tabs/library`, `/reminders`, `/notifications`            | no        | No instructions                             |
| `/tabs/profile`, `/profile/edit`, `/settings`              | no        | No instructions                             |
| `/tabs/notes` (Personal Notebook, `features/notebook`)     | no        | The reader's own notes, not pattern content |
| splash, onboarding, auth                                   | no        |                                             |

A new route that renders pattern text, quotes or images of instructions must set `meta.protectContent`. A unit test
(`routeProtection.test.ts`) pins the exact protected set; update it deliberately.

## What `FLAG_SECURE` covers

- Screenshots taken with the system shortcut or the system UI of the app window: blocked (the system shows a message and the
  image is black or not saved).
- Screen recording and casting through the system `MediaProjection`: the protected window is recorded black.
- The recent-apps (task switcher) thumbnail: blank. On API 33+ the plugin also calls `setRecentsScreenshotEnabled(false)`.
- Non-secure displays (an external display or cast target that does not support secure content) show nothing for the window.

## What it does NOT cover

- An external camera pointed at the screen, or a person copying text by hand.
- Rooted or otherwise compromised devices, emulators with hooks, modified firmware.
- Some OEM or accessibility capture paths that bypass the window flag, and apps with the right system privileges.
- **Screen readers and accessibility services read the text** (TalkBack, voice reading): they are intentionally kept working.
- Android's own selection toolbar entries ("Share", "Web search") on selected article text: the page cannot intercept them;
  `copy`, `cut`, `dragstart` and the context menu are blocked in the page as a deterrent only.
- Other windows than the activity window (dialogs, popups), none of which carry pattern content.
- Content that was already copied elsewhere, and DRM-grade protection of any kind. Do not claim it.

## Verification checklist (Android, on a device)

Run each step with a protected pattern (any pattern, the flag is ignored) on a real device, in English and Arabic where
stated. Write the Android version, the device and the result. Nobody has run this yet.

| #   | Check                                                                                                                                           | Android version | Device | Result  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | --------------- | ------ | ------- |
| 1   | Home: take a screenshot. It works (the screen is captured normally).                                                                            |                 |        | NOT RUN |
| 2   | Open a pattern: take a screenshot. It is blocked (system message, black or no image).                                                           |                 |        | NOT RUN |
| 3   | Start a screen recording BEFORE opening a pattern, open it, scroll, stop. The pattern part of the recording is black.                           |                 |        | NOT RUN |
| 4   | Open a pattern, THEN start a screen recording while viewing, stop. The recording of the pattern is black.                                       |                 |        | NOT RUN |
| 5   | Open full-screen images (and the contents/search sheet, voice sheet): screenshots are blocked on each.                                          |                 |        | NOT RUN |
| 6   | Select text, create a highlight, open the sticky-note editor (quote visible): screenshots are blocked on the highlight and on the note editor.  |                 |        | NOT RUN |
| 7   | With a pattern open, press Home (app in background), come back: still blocked; no pattern content flashes unprotected.                          |                 |        | NOT RUN |
| 8   | With a pattern open, open the recent-apps screen: the app thumbnail is blank.                                                                   |                 |        | NOT RUN |
| 9   | Lock the screen and unlock, or switch to another app and back (resume), and rotate the device: screenshots are still blocked.                   |                 |        | NOT RUN |
| 10  | Go back to Home: screenshots work again (protection is not stuck on). Check also Explore, Search, Profile, Settings, Personal Notebook.         |                 |        | NOT RUN |
| 11  | Repeat pattern, Home, pattern, notes, My Notes, Home quickly (at least 10 times): protected screens always blocked, unprotected always allowed. |                 |        | NOT RUN |
| 12  | Repeat steps 2, 6 and 10 in Arabic and in English; the notice text is exactly the specified sentence in each language and appears once.         |                 |        | NOT RUN |

Also record: a device where the plugin is missing or fails shows the "Screenshot protection could not be turned on" error
with Retry and **no** pattern text.

## Not covered by automated tests

The unit tests use a fake of the Capacitor bridge: they prove the web-side logic (reference counting, debounce, fail
closed, re-assert, route sequencing, reader gating, copy blocking) and that the Java source contains the expected calls and
the prepare script patches `MainActivity` correctly. They do **not** prove that Android blocks anything. That is exactly the
checklist above.
