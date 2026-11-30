# Android native plan (not implemented, nothing here is tested on a device)

Status: **plan only.** The Android project does not exist yet (`cap add android` has not been run). Everything in
`src/native/*` is an interface plus a **web fallback** (see each file's header). The web fallbacks are honest: they report
`supported: false`, keep tokens in memory, and the TTS is a timer simulation. No feature below may be described as working
until the acceptance checks pass on a real Android device (not an emulator only, not the browser).

Wiring rule: screens only call `useNative()` (`src/native/index.ts`). A Capacitor plugin replaces one service by returning it
from `createNativeServices()` (or `setNativeServices()` at start-up on Android). No screen imports a plugin.

Before starting: `pnpm install` for the chosen plugins, `npx cap add android`, commit the generated project, pin the
Capacitor major version (currently `^9` in `package.json`) and check every community plugin supports it.

## 1. Content protection (`native/contentProtection.ts`)

- **How:** a small custom Capacitor plugin (Kotlin) with `enable()` / `disable()`:
  `window.setFlags(FLAG_SECURE, FLAG_SECURE)` and `window.clearFlags(FLAG_SECURE)` on the main thread (`runOnUiThread`).
  `FLAG_SECURE` blocks screenshots and screen recording and blanks the Recents (task switcher) thumbnail.
- **Reader contract (already coded):** `useContentProtection(isProtected)` calls `enable()` when a `protected` pattern opens
  and `disable()` on leave/unmount; the notice text says the protection is active only when `getState().active` is true.
  Copy and share stay disabled in the UI for protected patterns either way.
- **Edge cases to handle:** call `disable()` when the reader leaves, when the app goes to the background and on sign-out;
  re-apply on resume (`@capacitor/app` `resume`); never leave the flag on for non-protected screens.
- **Device checks:** (1) with a protected pattern open, screenshot attempt gives a black/blocked image and the system
  message; (2) screen recording is black; (3) Recents thumbnail is blank; (4) after leaving the pattern a screenshot works
  again; (5) a non-protected pattern can be screenshotted; (6) rotating and returning from background keeps the flag.
- **Honesty:** rooted devices, mirroring through other means and a camera pointed at the screen are not covered. The UI keeps
  saying "deterrent, not a guarantee".

## 2. Text-to-speech (`native/tts.ts`)

- **How:** a custom plugin (Kotlin) around `android.speech.tts.TextToSpeech`, implementing the existing `TextToSpeech`
  interface: `load(units, lang)`, `speak(fromIndex)`, `pause/resume/stop`, `next/previous`, `seekBy`, `setRate`,
  `setSleepTimer`, `onBoundary`. One utterance per article block (`UtteranceProgressListener.onStart/onDone` drive
  `onBoundary` and the paragraph highlight). Pause is `stop()` plus remembering the block (the engine has no true pause).
- **Needs beyond the engine:** audio focus (`AudioManager.requestAudioFocus`, pause on loss), a foreground media service
  with a media-style notification (play/pause, previous/next paragraph) so playback survives the screen turning off,
  Bluetooth/headset controls through `MediaSession`, and the sleep timer running inside the service.
- **Languages:** `Locale("ar")` and English; check `isLanguageAvailable` and offer to install the voice data when missing;
  never claim an Arabic voice exists without checking.
- **Device checks:** Arabic and English articles read paragraph by paragraph; highlight follows the voice; speed 0.75-1.5;
  pause/resume; skip +-15 s approximation; phone call or another app interrupts and playback pauses; screen off keeps playing;
  notification controls work; sleep timer stops playback; missing Arabic voice shows a clear message.
- **Until then:** the UI label "Prototype: simulated voice" stays; remove it only after these checks pass.

## 3. Token storage (`native/secureSession.ts`)

- **How:** a secure-storage plugin backed by the Android Keystore (AES key in the Keystore, values in
  `EncryptedSharedPreferences` or equivalent). Store **only the refresh token** (and its expiry). The access token stays in
  memory. Evaluate a maintained community plugin first; write a small custom one if none supports the Capacitor major in use.
- **Wiring:** `apps/mobile/src/app/api.ts` currently uses `createMemoryTokenStore()`. On Android use a token store that
  reads/writes through `SecureSession` and restores the session at start-up with `refresh` (single-flight, refresh tokens are
  single use). Sign-out and `onSessionLost` clear it. Never use `localStorage`, IndexedDB or `Preferences` for tokens.
- **Device checks:** sign in, kill the app, reopen: signed in without a password; sign out: storage empty; rotate refresh
  once and confirm only the newest token is stored; after "clear data" the app is signed out; app backup is disabled for the
  secure file (`android:allowBackup="false"` or exclusion rules); a rooted/emulated device is out of scope.

## 4. Local reminder notifications (`features/library` Reminders)

- **How:** `@capacitor/local-notifications` (check Capacitor 9 support). Reminders live on the API (`/me/reminders`); on
  sign-in and after every change the app **reschedules all local notifications** from that list (idempotent, deterministic
  ids derived from the reminder id). `once` -> one trigger at date+time in the stored `timezone`; `daily` -> every day;
  `weekly` -> one repeating trigger per weekday. Disabled or deleted reminders are cancelled.
- **Android 13+:** request `POST_NOTIFICATIONS` at the moment the reader creates the first reminder, not at start-up. Exact
  alarms (`SCHEDULE_EXACT_ALARM`) are restricted: use inexact scheduling unless Play policy allows exact alarms for this use.
  Create a notification channel ("Reminders"). Tapping opens `/pattern/<id>` (or `/reminders`).
- **Reboot/timezone:** scheduled notifications can be lost after reboot or a timezone change: reschedule on app start
  and on `resume`.
- **Device checks:** once/daily/weekly fire at the right local time; disabled and deleted ones do not fire; survive app
  kill; survive reboot after the next app start; timezone change; permission denied shows a clear message in the app; the
  prototype notice on the Reminders page is removed only after these pass.

## 5. Push notifications (`native/push.ts`)

- **How:** Firebase Cloud Messaging via `@capacitor/push-notifications` plus a Firebase project and `google-services.json`
  (not committed; kept out of git like every secret). On sign-in: request permission (Android 13+), get the FCM token, send it
  to the API (the API stores it; the Worker currently runs push as a dry-run, so real delivery needs a server-side FCM
  sender first). On token refresh, send the new token; on sign-out, unregister it.
- **Payload contract:** `{ title, body, route? }` where `route` is an in-app path (`/pattern/<id>`). Ignore any other shape.
- **Device checks:** token reaches the API; a test message arrives in foreground (`onMessage`), background and killed
  state; tapping opens the route; permission denied is handled; sign-out stops delivery to that device.

## 6. Ads (`native/ads.ts`)

- **How:** AdMob through a maintained Capacitor plugin (confirm Capacitor 9 support), initialised only when the API config
  (`getAdConfig`) says ads are on. All patterns are free; there is no paid or ad-free tier in the app. Use **native/banner** units in the reader between sections, never inside instructions, over the audio player,
  notes or navigation. Each placement reserves a fixed height (`slotFor()`), so the article never jumps.
- **Compliance:** consent (UMP) before loading in regions that need it, "Ad" label on every unit, test ad unit ids in every
  non-release build, real ids only in the release build config, and the app-ads.txt/Play declarations done outside this repo.
- **Device checks:** slot height equal before and after load (no layout shift); no ad while the mini player is open; no ad in
  protected-pattern instruction blocks; consent flow; ads off when the config says off; offline shows nothing, not a gap.

## 7. App lifecycle (`native/lifecycle.ts`)

- **How:** `@capacitor/app` `pause` / `resume` replace the web `visibilitychange` fallback. The reader already flushes the
  reading position on `pause`; the in-memory write queue also retries on `resume`.
- **Device checks:** scroll, press Home within a second, kill the app from Recents, reopen: the position is restored (block
  first); an unsaved note waiting in the queue is **lost when the process is killed** (by design: note text is never written
  to local storage), and the "not saved yet" banner was visible while it waited.

## 8. Release gate for native work

Do not mark any item above done in the README or UI until: the plugin is merged, the device checks for that item are run and
written down (device model, Android version, date), and the web fallback still passes `pnpm --filter @amigurumi/mobile test`.
