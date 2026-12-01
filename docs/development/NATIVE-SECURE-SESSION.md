# Native secure session (stay signed in after the app is closed)

**Status: written and unit-tested against fakes. NOT verified on a device or an emulator.** No Android device or emulator was
available when this was built (see `ANDROID-DEMO-BUILD.md`). The Java compiled with Gradle (`assembleDebug`), which proves it
type-checks, not that it works. Nothing below may be described as working natively until the checklist at the end has been run
on a real phone and its rows changed from `NOT RUN`.

## What it does

Before this, the API client kept both tokens in memory, so closing the app signed the reader out. Now the **refresh token**
(and what is needed to use it) is kept in Android Keystore-backed storage and used at start-up to sign the reader back in.

| Piece                                                                                  | Where                                                                                         |
| -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Native plugin `SecureSession` (`isAvailable`, `get`, `set`, `remove`, `clear`)         | `apps/mobile/native/android/SecureSessionPlugin.java`                                         |
| Registration in `MainActivity` (idempotent, third plugin)                              | `apps/mobile/scripts/android-prepare.mjs`                                                     |
| Bridge, payload parsing, error codes                                                   | `apps/mobile/src/native/secureSessionPlugin.ts`                                               |
| `SecureSession` service: Keystore on Android, memory with `persistent:false` elsewhere | `apps/mobile/src/native/secureSession.ts`, wired in `native/index.ts`                         |
| Persistent token store: write-through, ordered, `hydrate`, `flush`, `forget`           | `packages/api-client/src/persistentTokens.ts`                                                 |
| Refresh-then-retry, flush after rotation, concurrent 401s                              | `packages/api-client/src/client.ts`                                                           |
| Start-up restore, splash gate, first navigation waits                                  | `app/sessionRestore.ts`, `SessionRestoreGate.vue`, `app/router.ts`, `main.ts`                 |
| Sign-out, deletion, session loss, account switch                                       | `app/userState.ts`, `app/sessionLifecycle.ts`, `useAccountActions.ts`, `useCompleteSignIn.ts` |

Native design: one AES-256-GCM key in the `AndroidKeyStore` provider (alias `sa.amigurumi.patterns.secure_session.v1`), not
exportable, `setRandomizedEncryptionRequired(true)` (the Keystore chooses a fresh random 12-byte IV for every write), no user
authentication (the app must restore silently), StrongBox requested on API 28+ with a plain-Keystore fallback. Each value is stored
as `v1.` + Base64(IV || ciphertext+tag) in the private SharedPreferences file `amigurumi_secure_session`. The key alias and the
entry name are GCM associated data, so an entry copied to another name fails authentication. Writes use `commit()` so the call
resolves only after the bytes are on disk. All work runs on one background thread, in arrival order. Any entry that cannot be read
(key permanently invalidated, key missing after a restore, authentication tag mismatch, corrupt text) is deleted and reported as
absent: the caller never sees an exception or garbage and the reader signs in again.

## Threat model

| Threat                                                                | Covered?                                                                                                                                                                                                                                                                                                                                                          |
| --------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Another app reading the app's files                                   | **Yes.** The file is private to the app (`MODE_PRIVATE`) and its content is ciphertext; the key is in the Keystore and cannot be exported.                                                                                                                                                                                                                        |
| Someone copying the app's data directory off the device (adb, backup) | **Yes, by two layers.** `android:allowBackup="false"` (the demo build script enforces it) keeps the file out of backups, and a copied file is useless without the Keystore key, which never leaves the device. If backup or data-extraction rules are ever added they must exclude `amigurumi_secure_session`; `android-prepare.mjs` warns when such rules exist. |
| Swapping or replaying entries                                         | **Yes.** Key alias and entry name are authenticated data.                                                                                                                                                                                                                                                                                                         |
| Tampered or corrupted file                                            | **Yes.** GCM fails authentication; the entry is deleted and the reader signs in again.                                                                                                                                                                                                                                                                            |
| Tokens in logs, URLs, analytics, error messages, devtools, pinia      | **Yes (tested).** The bridge reduces errors to a code; nothing logs token content; the pinia session store holds the profile only; a static test scans the source for storage and logging misuse.                                                                                                                                                                 |
| Rooted or otherwise compromised device                                | **No.** Code with root, or running as the app, can ask the Keystore to decrypt. Hardware backing makes the key non-extractable, not unusable. Out of scope.                                                                                                                                                                                                       |
| Device without a screen lock                                          | **Weaker.** The key is created without user-authentication, so it works silently; Android still keeps it in the Keystore, but a device without a lock screen offers little resistance to someone holding it. The app does not check for a lock screen.                                                                                                            |
| Uninstall, "Clear data", factory reset                                | The key and the file are removed with the app. The reader signs in again. This is expected, not a bug.                                                                                                                                                                                                                                                            |
| Restoring the device from a backup or moving to a new phone           | The file may not travel (backups are off); if it does, the key is missing, the entry is deleted on first read, the reader signs in again.                                                                                                                                                                                                                         |
| Lock-screen removal or biometric change invalidating the key          | The key does not require authentication, so it is normally not invalidated. If a device invalidates it anyway, the entry is deleted and the reader signs in again.                                                                                                                                                                                                |
| Theft of the stolen refresh token itself                              | Rotation makes a refresh token single-use. The server treats reuse of an old one as theft and revokes the session (see the risk section below).                                                                                                                                                                                                                   |

The web build has **no** secure storage. Tokens stay in memory (`persistent:false`) and a reload signs the reader out. They are
never put in `localStorage`, `sessionStorage`, IndexedDB or Capacitor Preferences (all plain text; `AGENTS.md`).

## What is stored

One entry, name `session`, value (versioned JSON):

```json
{ "v": 1, "refreshToken": "…", "refreshTokenExpiresAt": "2027-01-01T00:00:00.000Z", "userId": "…" }
```

- The **access token is never stored.** It is minted by a refresh at start-up (15-minute JWT).
- `userId` identifies the owner so a different account signing in can be recognised.
- On read the payload is validated with Zod (strict). Another `v`, a missing or extra field, a bad date, or an already-expired
  refresh token means "ignore and remove". A device where reading fails is treated as signed out for this run and nothing is deleted.

## Refresh-token rotation: ordering in words

The server rotates the refresh token on every refresh and treats reuse of an old one as theft (it revokes the session). So the
new token must be durable before anything can depend on the old one being the stored copy.

1. A request gets `401`, or the first request after a restart finds a stored refresh token but no access token.
2. The client starts **one** refresh (`refreshing` is a shared promise). Every other request that needs it waits on that promise.
3. The server answers `200` with a new pair. The client puts it in memory (`tokens.set`), which queues the write-through
   (a single promise chain: writes reach storage in the order they were issued, whatever each takes; the last one wins).
4. The client **awaits `tokens.flush()`**, which resolves when the chain is empty, that is, when the new refresh token is on disk.
5. Only then does the refresh promise resolve. Waiting requests and the original request are retried with the new access token.
6. A `401` that arrives late (after another request already completed a refresh) is retried with the new token and does **not**
   start another rotation (the client remembers which access token each request was sent with).

A pair that nobody owns is not stored. A refresh keeps the owner. Login and register pass the user id from the response.

## Restore at start-up

`main.ts` reads secure storage before the first navigation (`restore.start()`). If a refresh token is there, the splash is shown
(`SessionRestoreGate`, never the sign-in screen) while `getMe` runs: the client refreshes first (no access token yet), stores the
rotated token, then asks for the profile. Every navigation guard waits for the outcome (`whenSessionKnown`). Restore starts from empty
caches (it is a cold start); only the profile is filled in.

| Outcome                                               | What happens                                                                                                                                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nothing stored (or the web build)                     | Signed out at once; the normal first-run flow (splash, onboarding, home).                                                                                                                                                                              |
| Stored, refresh and `getMe` succeed                   | Signed in; the rotated token is already stored; onboarding is marked seen.                                                                                                                                                                             |
| Refresh answers `401` or `403`                        | The stored entry and memory are cleared (and the secure file wiped), signed out, the sign-in screen opens **once** with the "session expired" notice. No retry loop.                                                                                   |
| Refresh or `getMe` fails with network error, 5xx, 429 | **The session is kept.** The splash becomes the usual error state ("You are offline" or the translated error) with **Try again**. Retry reuses the stored token; a double tap runs one attempt. The reader is never signed out for a flaky connection. |
| Refresh answers `409` (another refresh won)           | Session kept, error state with Try again.                                                                                                                                                                                                              |
| Stored data is corrupt, another version, or expired   | Ignored and removed; signed out without an error.                                                                                                                                                                                                      |
| Secure storage cannot be read (Keystore error)        | Signed out for this run; nothing is deleted; the next sign-in overwrites. A console warning with a fixed text (no content) is written.                                                                                                                 |
| No plugin, or the Keystore probe fails                | Memory session, `persistent:false`; the Settings notice says tokens live in memory only. Never pretends.                                                                                                                                               |

## Sign-out, deletion, session loss, account switch

All four use the same two helpers (`forgetUserState`, `wipeCredentials` in `app/userState.ts`).

- **Sign out:** the stored refresh token is removed **first** (`tokens.forget()`, then the memory pair stays so `/auth/logout`
  can still be sent), the logout call is best effort, then tokens and the whole secure file are wiped, the session user is set to
  `null` and the query cache is cleared, then navigation to sign-in. If the app is killed during the network call the old session
  cannot come back. A refresh during that call is not written to storage.
- **Account deletion:** same order. If deleting fails the reader stays signed in and the session is **stored again**.
- **Session lost** (refresh `401`/`403`): the client clears the store, waits for the removal to finish, then calls
  `onSessionLost`, which also wipes the secure file, forgets the user and every cache, and opens sign-in once. Only the pair that was rejected is
  forgotten: if another sign-in replaced it meanwhile, nothing is cleared.
- **Account switch:** when login or register succeeds for a user id different from the one the store or the session holds, the client
  calls `onSignIn` **before** it stores the new tokens, which forgets everything of the previous account. `completeSignIn` applies the same rule where the
  user is set. "Forgetting" means: session user to `null`, which the per-account stores already watch (notebook notes, drafts and write queue,
  favourites, the note and highlight write queue, reading-preference sync), plus `queryClient.clear()` for every cached
  answer (annotations, library, profile, notifications, ...). A request of account A that is still in flight is never replayed
  under account B.

## Risk: the window between the server rotating and the disk write

If the app is killed, the phone dies, or the response is lost after the server rotated the token but before the new one is
committed, the stored token is the old, already-used one. On the next start the refresh is rejected as reuse (`401`), the server
revokes the session, and the reader signs in again once with the "session expired" notice. The window is milliseconds (one
`commit()`), and the client never uses a new pair before it is durable, but it cannot be zero, and a lost response cannot be
fixed on the client. A short server-side grace period for the immediately previous refresh token (backend, not done here) would
remove it; that would be a backend decision.

## Verification

Automated (Vitest, fakes; no device): payload parsing (valid, expired, corrupt, wrong version, extra field), ordered write-through under
slow storage, `flush`, rotation durable before the retried request, 5 concurrent 401s cause one refresh and the newest token is stored,
late 401 does not rotate again, refresh 401 clears and reports once, network, 503, 429 and 409 keep the session, logout and
deletion clear storage even when the network fails and remove it before the call, account A then B leaves no A data (real pinia, query client, notebook
store), no token in console or pinia state, a static scan for plain-text storage and token logging, bridge parsing, the plugin source
guards, the third plugin in `android-prepare`. Java compile check: Gradle `assembleDebug`.

### Device checklist

Run on a real phone (not only an emulator) with the demo APK, and record the Android version, device and result. **Every row is `NOT RUN`.**

| #   | Check                                                                                                                                                            | Result  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | Sign in, swipe the app away from recents, reopen: the splash shows, then the signed-in home. No password asked.                                                  | NOT RUN |
| 2   | Same after the phone is rebooted and unlocked once.                                                                                                              | NOT RUN |
| 3   | Settings notice shows the "secure storage ... not verified" line (not the "memory" line): `isAvailable()` is true on this device.                                | NOT RUN |
| 4   | Sign out, kill the app, reopen: signed out. Inspect (rooted or debuggable build only): the preference file has no `session` entry.                               | NOT RUN |
| 5   | Sign in, let the access token expire (15 min), open a screen: one refresh, the screen loads, the app is still signed in after a restart.                         | NOT RUN |
| 6   | Open Library, Notebook and Notifications together after waiting 15 min: one `/auth/refresh` in the server log, all three load.                                   | NOT RUN |
| 7   | Airplane mode, kill the app, reopen: splash, then "You are offline" with Try again; the reader is NOT signed out; turn the network on, tap Try again: signed in. | NOT RUN |
| 8   | Staging returns 503 (or the Worker is stopped) at start-up: same as 7.                                                                                           | NOT RUN |
| 9   | Revoke the session on the server (or let the refresh token expire), reopen: sign-in opens once with the session-expired notice; reopen again: sign-in, no loop.  | NOT RUN |
| 10  | Sign in as A, create a note draft and open Library; sign out; sign in as B: no A notes, draft, favourites or library items appear.                               | NOT RUN |
| 11  | Sign in as A, go to the sign-in screen without signing out and sign in as B: same as 10.                                                                         | NOT RUN |
| 12  | Delete the account: signed out, home screen; reopen the app: signed out, the old token is not accepted.                                                          | NOT RUN |
| 13  | Settings > Apps > Clear data: reopen: signed out, no crash, signing in works again (new key is created).                                                         | NOT RUN |
| 14  | Uninstall and reinstall: signed out; no crash.                                                                                                                   | NOT RUN |
| 15  | Change or remove the screen lock, reopen: still signed in or, if the device invalidated the key, signed out without a crash.                                     | NOT RUN |
| 16  | `adb shell run-as` on a debug build: the file `shared_prefs/amigurumi_secure_session.xml` holds only `v1.`-prefixed ciphertext, no readable token.               | NOT RUN |
| 17  | `adb backup` / device-to-device transfer: the file is not included (`allowBackup=false`).                                                                        | NOT RUN |
| 18  | Kill the app (force stop) during a refresh several times in a row: record how often the next start signs out (the rotation window).                              | NOT RUN |
| 19  | A StrongBox device and a device without StrongBox both start and restore.                                                                                        | NOT RUN |
| 20  | Arabic and English: the splash, the offline error state and the sign-in notice read correctly and mirror in RTL.                                                 | NOT RUN |
| 21  | `adb logcat` over a full sign-in, restart and sign-out: no token, no stored value and no Keystore message appears in any line.                                   | NOT RUN |
