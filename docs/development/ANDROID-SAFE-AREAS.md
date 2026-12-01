undefined EMULATOR OK (sign-in keyboard) |undefined EMULATOR OK (Android 15, WebView 124) |undefined EMULATOR OK (Android 15, WebView 124) |undefined EMULATOR OK (Android 15, WebView 124) |undefined EMULATOR OK (Android 15, WebView 124) |# Android safe areas, status bar and bottom navigation

Fixes for three problems seen on a real phone running the demo APK (0.9.1-demo): the status bar covered the Home header and
the search field, the bottom navigation was far taller than designed, and content sat behind it.

**Not yet run on a physical phone.** The geometry is proven in a browser with the insets Android reports simulated (see
"How it is tested") and then confirmed on an Android 15 emulator (WebView 124; gesture and three-button navigation). What the
phone's own WebView reports is on the device checklist.

## Root causes

| Symptom                                                          | Root cause                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| ---------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status bar over the header, logo, bell and search                | The target SDK is 37, so Android draws the WebView edge to edge. With `viewport-fit=cover` the WebView reports the real insets through `env(safe-area-inset-*)` (WebView 140+) or Capacitor pads the WebView itself (older). The design tokens already mapped `--ag-safe-top` to `env(safe-area-inset-top)`, but **only Ionic's own `ion-header` used it**. Screens with a custom top bar (Home, Explore, Auth, Onboarding) never applied it, so each screen was inconsistent |
| Bottom bar about 180dp instead of about 112dp (three-button bar) | Ionic forces `box-sizing: content-box !important` on `ion-tab-bar`. The old rule gave it `min-block-size: nav + inset` **and** padded the bottom by the inset again, so the inset was counted twice (measured: 161px instead of 112px with a 48px inset, then 181dp for 72dp nav + 2 x 48dp)                                                                                                                                                                                  |
| Content under the bottom bar                                     | Tab pages added the bottom inset to their own padding although the bar already consumed it, so spacing at the end of lists was doubled, and the bar itself was too tall                                                                                                                                                                                                                                                                                                       |

## The fix: one place for each inset

| Inset                               | Where it is applied                                                                                                                                                                                                                                                                                                       | File                              |
| ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| Top, left, right                    | The root router outlet (`ion-app > ion-router-outlet`) starts below the status bar and the display cutout. Every page lives inside it, so no page needs its own top padding. `--ion-safe-area-top` is 0 inside pages so Ionic toolbars do not add it again; overlays (modal, popover, alert, toast...) get the real value | `apps/mobile/src/theme/ionic.css` |
| Bottom                              | The tab bar adds it once, as bottom padding (its background reaches the screen edge behind the gesture bar or the three buttons). Pages inside the tabs see `--ag-safe-bottom: 0px`; pages outside the tabs (reader, settings, edit profile...) keep the real value for their own bottom padding                          | `TabsPage.vue`, `theme/ionic.css` |
| Bottom, pages outside the tabs      | A strip as high as the inset, in the page background, closes the navigation zone so scrolling content never shows behind the buttons or the gesture handle                                                                                                                                                                | `theme/ionic.css`                 |
| Notches, punch holes                | `android:windowLayoutInDisplayCutoutMode=shortEdges` (values-v28 theme, written by `scripts/android-brand.mjs`); the cutout height is part of `env(safe-area-inset-top)`                                                                                                                                                  | `scripts/android-brand.mjs`       |
| Keyboard                            | `interactive-widget=resizes-content` in the viewport meta, so the layout resizes when the keyboard opens                                                                                                                                                                                                                  | `index.html`                      |
| Status / navigation bar icon colour | Follows the APP theme (not the phone's): light icons on the dark theme, dark icons on light and sepia                                                                                                                                                                                                                     | `src/native/systemBars.ts`        |

Capacitor's `SystemBars` plugin (bundled with `@capacitor/core`) is configured in `capacitor.config.ts`:
`insetsHandling: native` (padding on old WebView with `env()` = 0, real `env()` values on WebView 140+, never both),
`initialViewportFitValueHint: cover`, `style: DEFAULT`. No hardcoded top padding, no per-device workaround, no new dependency.

Bottom navigation: the visible tab row is `--ag-bottom-nav` = **64px** (design target 60 to 72dp, was 72), plus one system
inset. Labels are at most two lines, wrapped only between words. Height is explicit, so a long label or a larger system font
cannot make the bar grow.

## How it is tested

`tests/e2e/specs/mobile/native-layout.spec.ts` (runs in CI in mock mode) sets `--ag-safe-top` / `--ag-safe-bottom` to what a
punch-hole phone reports (32px top; 48px bottom with the three-button bar, 20px with gesture navigation) and checks, for each
of the five tabs at 320, 360, 375, 390 and 412px, in Arabic and English, and for the dark and sepia themes:

- pages start exactly below the status bar and nothing is painted in the status bar area
- the tab bar is exactly 64px + the inset high and reaches the screen edge
- the page ends where the bar starts, its last item can be scrolled above the bar, no tab label is clipped
- no horizontal overflow
- screens outside the tabs start below the status bar and keep the real bottom inset; tab pages see 0

Unit tests: `TabsPage.test.ts` (bar rules: border-box trap, single inset), `systemBars.test.ts` (icon style per theme).

## Device verification checklist

Run on a real phone. Record the Android version, the device, the navigation mode and the result. Nobody has run this yet.

| #   | Check                                                                                                   | Expected                                                                                  | Result  |
| --- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | ------- |
| 1   | Home, three-button navigation: look at the logo, bell and search field                                  | All of it starts below the status bar, nothing touches the clock                          | NOT RUN |
| 2   | Same with gesture navigation                                                                            | Same                                                                                      | NOT RUN |
| 3   | A phone with a notch or punch-hole camera: Home, Explore, a pattern                                     | Nothing is hidden by the camera cut-out                                                   | NOT RUN |
| 4   | Status bar icons in the Light, Dark and Sepia reading themes (Profile > Settings > Reading preferences) | Icons readable in all three, also the navigation bar icons                                | NOT RUN |
| 5   | Bottom navigation, three-button: height                                                                 | The tab row is about 64dp high; no large empty band under the labels                      | NOT RUN |
| 6   | Bottom navigation, gesture: height and edge                                                             | Tab row about 64dp, the bar background reaches the screen edge                            | NOT RUN |
| 7   | Arabic and English labels, "My Notebook" / "ملاحظاتي"                                                   | Whole words, at most two lines, no clipping                                               | NOT RUN |
| 8   | Scroll Home, Explore, Library, Notes and Profile to the very end                                        | The last item is fully visible above the bottom bar                                       | NOT RUN |
| 9   | Sign-in, Register and Forgot password screens                                                           | The last line (for example "Create account") can be scrolled above the system bar         | NOT RUN |
| 10  | Settings, Edit profile, Notifications, Reminders, My notes                                              | The last row is reachable above the system bar                                            | NOT RUN |
| 11  | Open the pattern reader and scroll to the end (with and without the voice mini-player)                  | Footer and credits are reachable; mini-player clears the system bar                       | NOT RUN |
| 12  | Open the keyboard in the Explore search field and in a Notebook note                                    | The field stays visible, the page scrolls, the bottom bar is not stuck above the keyboard | NOT RUN |
| 13  | Change the phone font size to the largest                                                               | The tab bar keeps its height; labels stay readable                                        | NOT RUN |
| 14  | Repeat 1, 5 and 8 on Android 14, 15 and 16 where available                                              | Same result                                                                               | NOT RUN |
| 15  | An older phone whose Android System WebView is older than version 140                                   | Same result (the WebView is padded natively instead of reporting insets)                  | NOT RUN |

## Real phone verification (HONOR 400, Android 16, WebView 157, three-button navigation)

0.9.1 reproduced the reported bug exactly (status bar over the logo, bell and search; tall bottom bar). 0.9.2 fixed both on
this phone: Home, Explore and Profile start below the status bar, the tab row is compact and flush above the buttons, status
bar icons readable on the dark theme, the Back chain works (tab to Home, toast "اضغط مرة أخرى للخروج من التطبيق", two quick
presses leave the app), screenshots of the reader are refused by Android.

It also found one more problem the emulators had not: on screens **outside the tabs** (category, reader, settings...) the
content scrolled under the transparent navigation buttons. Fixed in 0.9.3 with a strip as high as the system inset, in the
page background, at the bottom of every page that has no tab bar (`theme/ionic.css`, test "close the system navigation
zone").

## Emulator verification (Android 15, WebView 124)

Signed 0.9.2-demo APK on the `google_apis` Android 15 image, 1080x2400: Home header, logo, bell and search start below the status
bar; the tab row is 64dp plus one system inset (three-button: the bar ends exactly above the navigation buttons; gesture: the bar
background reaches the edge); the last Home item scrolls fully above the bar; the keyboard resizes the page on the sign-in
screen. Screenshots are in the delivery folder under `screenshots/android-emulator/`.

Also tried: an Android 16.1 emulator image. Its WebView is 134 (still below 140) and the image was unstable in this setup
(screenshots crash the guest graphics), so it gave no result.

## Not verified on a device

WebView 140+ (the path the phone is most likely on; no emulator image with such a WebView was available), older WebView behaviour; the real insets on three-button navigation, gesture navigation, notches and
punch holes; status-bar icon contrast; keyboard behaviour; Android 14, 15 and 16. See `client-demo/ANDROID-DEVICE-CHECKLIST.md`.
