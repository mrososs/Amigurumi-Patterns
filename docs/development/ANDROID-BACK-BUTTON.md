# Android hardware Back button

Status: **implemented and unit-tested; nothing here has been run on an Android device or emulator.** Every row of the device checklist at the end is `NOT RUN`.

## Root cause of "Back exits the app"

Capacitor 9 core has **no** Back handling. In `@capacitor/android` (`Bridge.java`, `BridgeActivity.java`, `BridgeWebViewClient.java`) there is no `OnBackPressedCallback`, no `onBackPressed`, no `canGoBack`/`goBack`, and no `backbutton` event. With nothing registered, AndroidX gives the press to the activity's default behaviour: **finish the activity**, which is the app closing. It does not matter that the router has history or that the WebView could go back.

Back handling lives in the official `@capacitor/app` plugin (`AppPlugin.java`), which the app did not depend on, so the plugin was not even in the APK. This app had no handler at all, and no other code path reaches Back.

What `@capacitor/app` 9 does once it is installed (read from `AppPlugin.java`):

| Situation                                       | Result                                                                                                                                                                                                                         |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Plugin present, **no** JS `backButton` listener | If `webView.canGoBack()` it calls `webView.goBack()` (browser history); otherwise nothing is consumed and the default applies (the activity closes). Not enough on its own.                                                    |
| Plugin present, a JS `backButton` listener      | The press is **not** handled natively. It fires the plugin event `backButton` `{ canGoBack }` **and** the DOM event `backbutton` on `document`. The app must act, including `App.exitApp()` (which calls `activity.finish()`). |

Plugin options (`capacitor.config.ts`): `disableBackButtonHandler` (default off) and `enableEdgeGestureHandler` (default off, Android 14+ predictive-back edge events). Neither is changed here.

### Ionic

- `@ionic/core` `startHardwareBackButton()` listens to the DOM `backbutton` event and runs the highest-priority handler registered through the `ionBackButton` event. Overlays register at priority 100 (`ion-modal`, alert, action sheet, popover, loading) when `backdropDismiss` is true; the menu at 99. **`@ionic/vue` and `@ionic/vue-router` register no handler of their own**: nothing in Ionic Vue navigates back for you.
- Ionic computes "the last presented overlay" including `ion-toast`, so a toast on top of a sheet would stop Ionic's own handler from closing the sheet.
- Because a JS `backButton` listener also fires the DOM event, a second handler (ours) and Ionic's would both act on one press.

### Router facts (`apps/mobile/src/app/router.ts`, `@ionic/vue-router`)

- Tabs are children of `/tabs/`; `ion-tab-button` navigation goes through `changeTab` and **pushes** history entries, so history exists even at a tab root. Back at a tab root therefore cannot rely on "no history": it needs its own rule.
- The app mostly pushes between screens and replaces for sign-in/out, splash, onboarding exit and notebook save/delete. `/` redirects to `/splash`; `/splash` replaces itself with `/onboarding/1` or `/tabs/home`. First-run readers are sent to `/splash` by the guard for every route except auth and onboarding.
- Going back must use the router so guards run: the notebook editor's `onBeforeRouteLeave` (unsaved-changes dialog) and the reader's `ionViewWillLeave` (flush progress and preferences, stop the voice).

## Design

One handler, registered once, in three small pieces:

| File                                      | Role                                                                                                                                                                               |
| ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/mobile/src/app/backNavigation.ts`   | Pure logic: the route table (`BACK_RULES`), the double-press rule, and `createBackHandler(deps)`. No Ionic, Capacitor or DOM. All rules are unit-tested with fakes.                |
| `apps/mobile/src/app/androidBack.ts`      | `installAndroidBack()`: registers ONE `App.addListener('backButton')`, idempotent (also against two calls in the same tick), no-op outside a native app, `uninstallAndroidBack()`. |
| `apps/mobile/src/app/startAndroidBack.ts` | Wires the real app: Ionic router (`canGoBack`, `back`, `navigate`), session-restore and preferences stores, toast, `App.exitApp()`. Called once from `main.ts`.                    |
| `apps/mobile/src/app/overlays.ts`         | Finds and dismisses the topmost presented Ionic overlay (toasts excluded), with the `backdrop` role.                                                                               |
| `apps/mobile/src/app/backRegistry.ts`     | Tiny registry (`registerBackClosable`) for temporary UI that is not an Ionic overlay. Components use `shared/components/useBackClosable.ts`.                                       |

`main.ts` also sets `hardwareBackButton: false` in the Ionic config, so Ionic does not act on the same DOM event: `overlays.ts` is the only place that closes overlays on Back.

### Priority for one press

| #   | Condition                                                                            | What happens                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Stored session is being restored (`restore.phase === 'restoring'`)                   | Nothing (the app is covered by the splash). If the restore **failed** (error state with Retry): the double-press exit.                                                                                                                                            |
| 1   | An Ionic overlay is open (`ion-modal` sheets, alert, action sheet, popover, loading) | Dismiss the topmost with role `backdrop`. An overlay with `backdropDismiss: false` swallows the press and stays. Toasts are ignored.                                                                                                                              |
| 2   | Temporary UI registered through `useBackClosable` (newest first)                     | Close it: reader search marks, reader selection toolbar (and the text selection), typed Explore search text, `NotebookDialog` (leave-without-saving, delete, conflict, draft offer). A dialog that cannot be dismissed (`dismissable: false`) swallows the press. |
| 3   | The route's rule (table below)                                                       | History back, parent replace, tab root to Home, or the double press.                                                                                                                                                                                              |

Our bottom sheets (`BottomSheet.vue`, `FilterSheet`, `ReadingPrefsSheet`) and alerts are all Ionic overlays, so they are rule 1 and need no registration; their `@did-dismiss` handlers run as for a backdrop tap. Page-level closables (reader, Explore) are only active while that page is the visible one (`ionViewWillLeave` / `ionViewWillEnter`), because Ionic keeps left pages mounted.

### Route table (the ONE place: `BACK_RULES` in `backNavigation.ts`)

"History" = `ionRouter.canGoBack()`. With history, Back is `ionRouter.back()` (guards and view hooks run). Without it, the parent is reached with `ionRouter.navigate(parent, 'back', 'replace')`.

| Route                                                        | Rule                                                                                                                                                | Parent when there is no history |
| ------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| `/`, `/splash`                                               | Nothing (the splash leaves by itself).                                                                                                              | n/a                             |
| `/onboarding/1`                                              | Root of the app: double press. History is ignored on purpose (it must never return to the splash).                                                  | n/a                             |
| `/onboarding/2`, `/onboarding/3`                             | Previous step.                                                                                                                                      | `/onboarding/<n-1>`             |
| `/auth/login`, `register`, `forgot`, `reset`, `verify-email` | History back. Nothing behind and onboarding done: Home. Nothing behind and onboarding **not** done: double press (Home would bounce to the splash). | `/tabs/home`                    |
| `/tabs`, `/tabs/home`                                        | Root of the app: double press.                                                                                                                      | n/a                             |
| `/tabs/explore`, `library`, `notes`, `profile`               | Go to Home with `navigate('/tabs/home', 'root', 'replace')`, with or without history (so no loop).                                                  | n/a                             |
| `/pattern/:id` (reader)                                      | History back, else parent.                                                                                                                          | `/tabs/home`                    |
| `/pattern/:id/notes`                                         | History back, else parent.                                                                                                                          | `/tabs/library`                 |
| `/library/notes`, `/reminders`                               | History back, else parent.                                                                                                                          | `/tabs/library`                 |
| `/notifications`                                             | History back, else parent.                                                                                                                          | `/tabs/home`                    |
| `/settings`, `/profile/edit`                                 | History back, else parent.                                                                                                                          | `/tabs/profile`                 |
| `/notebook/new`, `/notebook/:id`, `/notebook/:id/edit`       | History back, else parent.                                                                                                                          | `/tabs/notes`                   |
| `/search`, `/category/:id`                                   | History back, else parent.                                                                                                                          | `/tabs/explore`                 |
| Anything else (a future route)                               | History back, else parent.                                                                                                                          | `/tabs/home`                    |

A test checks that every route in `router.ts` matches an entry, so a new route cannot silently fall into the "anything else" row.

### Double press

At a root of the app (rows "root of the app" above, and the failed-restore state) the first press shows the toast and arms a window; a second press **within 2000 ms** calls `App.exitApp()`. A press after the window shows the toast again and does not exit. Closing an overlay or temporary UI does not count as a press. The toast uses `shared/components/useToast.ts` with a 2 s duration, is fire-and-forget (nothing waits on it) and is not a back target, so it cannot block the second press.

Text (`packages/localization/src/messages/common.ts`, key `app.pressBackAgain`): Arabic `اضغط مرة أخرى للخروج من التطبيق`, English `Press back again to exit`.

### Unsaved notebook changes

Back never bypasses `onBeforeRouteLeave`: history back and parent replace both go through the router, so the editor's guard opens its confirmation. A second Back while that dialog is open closes it (stay); the changes are kept. Covered by `backNavigation.router.test.ts` with the real router and the real `useLeaveGuard`.

### Web

`installAndroidBack` registers nothing when `Capacitor.isNativePlatform()` is false, and `startAndroidBack` returns before building anything. The browser's own history back is untouched. (With `hardwareBackButton: false`, Ionic adds a no-op `backbutton` listener; browsers never fire that event.)

## Build

`@capacitor/app` `^9` is a normal dependency of `apps/mobile`. `npx cap sync android` adds it to `capacitor.settings.gradle` and `capacitor.plugins.json` by itself; `scripts/android-prepare.mjs` (which only copies and registers the app-local plugins) needs no change. The plugin builds against the same SDK the project already uses (compileSdk 37).

## Device verification checklist

Everything below is `NOT RUN`: no device or emulator has been available. Run on the demo APK (Android system Back button, and the Android 13+ back gesture), in Arabic and English.

| #   | Step                                                                                        | Expected                                                                  | Result  |
| --- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------- |
| 1   | Home root: press Back once                                                                  | Toast "Press back again to exit"; app stays                               | NOT RUN |
| 2   | Home root: press Back twice within 2 s                                                      | App exits                                                                 | NOT RUN |
| 3   | Home root: press Back, wait over 2 s, press Back                                            | Toast again; app does not exit                                            | NOT RUN |
| 4   | Home -> Explore tab -> Back                                                                 | Home tab; Back again shows the toast (no loop)                            | NOT RUN |
| 5   | Home -> Library -> Notes -> Profile, Back                                                   | Home, not the previous tab                                                | NOT RUN |
| 6   | Home -> open a pattern -> Back                                                              | Home; reader progress saved, voice stopped                                | NOT RUN |
| 7   | Reader: open the contents sheet, Back                                                       | Sheet closes, stays in the reader                                         | NOT RUN |
| 8   | Reader: open appearance, voice (expanded) and note editor sheets one by one, Back each time | Each closes; preferences flushed for appearance                           | NOT RUN |
| 9   | Reader: select text (toolbar shows), Back                                                   | Toolbar and selection clear; stays in the reader; second Back leaves      | NOT RUN |
| 10  | Reader: contents sheet search, pick a result (marks appear), Back                           | Marks clear; stays; second Back leaves                                    | NOT RUN |
| 11  | Reader: show a toast (for example toggle save), open a sheet, Back                          | Sheet closes (the toast does not take the press)                          | NOT RUN |
| 12  | Reader -> Notes -> Back                                                                     | Previous page                                                             | NOT RUN |
| 13  | Explore: type a search word, Back                                                           | Text clears; second Back goes Home                                        | NOT RUN |
| 14  | Explore -> search results -> filter sheet open, Back                                        | Sheet closes; Back again returns to Explore                               | NOT RUN |
| 15  | Explore -> category, Back                                                                   | Explore                                                                   | NOT RUN |
| 16  | Profile -> Settings, Back; Profile -> Edit profile, Back                                    | Profile                                                                   | NOT RUN |
| 17  | Settings: delete-account alert open, Back                                                   | Alert closes                                                              | NOT RUN |
| 18  | Settings: language action sheet open, Back                                                  | Sheet closes                                                              | NOT RUN |
| 19  | Library -> Reminders, Back; Library -> My notes, Back                                       | Library                                                                   | NOT RUN |
| 20  | Notifications (from Home), Back                                                             | Home                                                                      | NOT RUN |
| 21  | Notebook: new note, type text, Back                                                         | "Leave without saving?" dialog; Back again closes it and keeps the text   | NOT RUN |
| 22  | Same dialog: tap "Leave"                                                                    | Leaves to the previous page                                               | NOT RUN |
| 23  | Notebook: edit a note, no changes, Back                                                     | Straight back                                                             | NOT RUN |
| 24  | Notebook editor with a draft offer or conflict dialog open, Back                            | Dialog stays (must be answered); app does not leave                       | NOT RUN |
| 25  | Notebook: delete dialog open, Back                                                          | Dialog closes; note kept                                                  | NOT RUN |
| 26  | Fresh install: splash, press Back during the splash                                         | Nothing happens                                                           | NOT RUN |
| 27  | Onboarding step 1, Back                                                                     | Toast; second Back exits                                                  | NOT RUN |
| 28  | Onboarding step 3 -> Back -> Back                                                           | Step 2, then step 1                                                       | NOT RUN |
| 29  | Onboarding -> sign in -> Back                                                               | Previous onboarding screen or app root rule, no exit on the first press   | NOT RUN |
| 30  | Signed out, Library tab (goes to sign-in) -> Back                                           | Previous page, not an exit                                                | NOT RUN |
| 31  | Sign-in -> Forgot -> Reset -> Back, Back                                                    | Forgot, then sign-in                                                      | NOT RUN |
| 32  | Cold start with a stored session on a slow connection: press Back during the splash/restore | Nothing happens; the app is not left                                      | NOT RUN |
| 33  | Same, with the server unreachable (error state with Retry), Back                            | Toast; second Back exits                                                  | NOT RUN |
| 34  | Deep link into a pattern (no history), Back                                                 | Home                                                                      | NOT RUN |
| 35  | Android 13+ predictive back gesture on any screen above                                     | Same behaviour as the button (no preview animation promise)               | NOT RUN |
| 36  | Rotate or background and return, then Back on Home                                          | Still the toast and double press; one handler only (no double navigation) | NOT RUN |
| 37  | Browser (desktop Chrome, `pnpm dev`): browser Back button                                   | Normal history; no toast, no exit                                         | NOT RUN |

## Residual risks

- Ionic router tab stacks: `canGoBack()` and `back()` across tab switches are Ionic's own logic and were not exercised on a device; tab roots avoid them by always going Home.
- Overlay choice follows Ionic's own rule (last presented overlay in the DOM); an overlay opened by a third-party component outside the five tags above would not be closed by Back.
- `/pattern/:id/notes` falls back to the library when there is no history (as specified), although the reader is arguably the closer parent.
- Predictive back (Android 14+ animation) is not enabled; the plugin option `enableEdgeGestureHandler` was left off.
