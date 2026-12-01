# Android device acceptance checklist (demo 0.9.1-demo)

**Nothing in this APK has been run on an Android device by the development team.** No emulator can run on the build machine
(hardware virtualisation is off) and no phone was attached. This checklist is the acceptance test. Mark each row PASS, FAIL
or a short note, and send the filled copy back.

Record once: phone model, Android version, installed text-to-speech engine and voices (Arabic, English), screen-lock type,
date, tester.

## 0. Start here: the 15-minute smoke test

| #   | Check                                                                                                                                                                 | Result |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ |
| S1  | Install `Amigurumi-Client-Demo.apk` (over the previous demo build if you have one). The icon and the name (Arabic: باترونات أميجورومي) are right and the splash shows |        |
| S2  | Sign in with the demo reader account. The Home screen shows real patterns with photographs, no broken images                                                          |        |
| S3  | Open a pattern in Arabic and one in English: headings, rows, step photographs, designer credit and source link are shown                                              |        |
| S4  | **Take a screenshot inside a pattern: it must be blocked.** Go back to Home: a screenshot works again                                                                 |        |
| S5  | **Open the recent-apps screen while a pattern is open: the thumbnail must be blank**                                                                                  |        |
| S6  | Listen (voice reader) to an Arabic pattern, then an English one: play, pause, resume, next paragraph, speed                                                           |        |
| S7  | Highlight a sentence and add a sticky note; they survive closing and reopening the app                                                                                |        |
| S8  | Create notes in "My Notebook" (a delivery note and a shopping list); they survive closing and reopening the app                                                       |        |
| S9  | **Force-close the app and reopen it: you are still signed in**                                                                                                        |        |
| S10 | Turn on airplane mode, reopen: a clear offline message, you are not signed out; turn it off and retry: it works                                                       |        |
| S11 | Save a pattern to favourites; it is in Library after a restart                                                                                                        |        |
| S12 | Sign out, sign in as another account (or create one): none of the first account's notes or favourites appear                                                          |        |
| S13 | Publish a change from the dashboard and see it in the app after pulling down to refresh, without reinstalling                                                         |        |

## A. Screenshot and screen-recording protection (12 steps)

| #   | Check                                                                                                                                           | Result (PASS / FAIL / notes) |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | Home: take a screenshot. It works (the screen is captured normally).                                                                            |                              |
| 2   | Open a pattern: take a screenshot. It is blocked (system message, black or no image).                                                           |                              |
| 3   | Start a screen recording BEFORE opening a pattern, open it, scroll, stop. The pattern part of the recording is black.                           |                              |
| 4   | Open a pattern, THEN start a screen recording while viewing, stop. The recording of the pattern is black.                                       |                              |
| 5   | Open full-screen images (and the contents/search sheet, voice sheet): screenshots are blocked on each.                                          |                              |
| 6   | Select text, create a highlight, open the sticky-note editor (quote visible): screenshots are blocked on the highlight and on the note editor.  |                              |
| 7   | With a pattern open, press Home (app in background), come back: still blocked; no pattern content flashes unprotected.                          |                              |
| 8   | With a pattern open, open the recent-apps screen: the app thumbnail is blank.                                                                   |                              |
| 9   | Lock the screen and unlock, or switch to another app and back (resume), and rotate the device: screenshots are still blocked.                   |                              |
| 10  | Go back to Home: screenshots work again (protection is not stuck on). Check also Explore, Search, Profile, Settings, Personal Notebook.         |                              |
| 11  | Repeat pattern, Home, pattern, notes, My Notes, Home quickly (at least 10 times): protected screens always blocked, unprotected always allowed. |                              |
| 12  | Repeat steps 2, 6 and 10 in Arabic and in English; the notice text is exactly the specified sentence in each language and appears once.         |                              |

## B. Voice reader: Android text-to-speech (26 steps)

| #   | Check                                                                                                                              | Result (PASS / FAIL / notes) |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | English pattern, English voice installed: Listen reads the first visible paragraph aloud, then continues paragraph by paragraph    |                              |
| 2   | Arabic pattern, Arabic voice installed: reads in Arabic; Western digits (stitch counts) are read sensibly                          |                              |
| 3   | Pause stops the sound at once; Play continues from about the last spoken word (note what was repeated)                             |                              |
| 4   | Pause and resume repeatedly in the same paragraph, and at the very end of a paragraph                                              |                              |
| 5   | Speed 0.75, 1, 1.5, 2: the speed changes; changing it while playing restarts from about the current word                           |                              |
| 6   | Next and previous paragraph while playing and while paused; previous on the first paragraph restarts it                            |                              |
| 7   | Repeat reads the current paragraph again from its start                                                                            |                              |
| 8   | Highlight: the paragraph is marked and scrolled into view; the word is marked (API 26+); article text and notes are unchanged      |                              |
| 9   | Highlight with reduced motion enabled: the scroll is instant                                                                       |                              |
| 10  | Highlight on an old WebView or API below 26: paragraph class only, no crash                                                        |                              |
| 11  | Arabic voice data removed or never installed: the missing-voice message appears in the UI language, nothing is read in English     |                              |
| 12  | Install voice data opens the installer (or the TTS settings); after installing and returning, Check again works, Play reads Arabic |                              |
| 13  | Device with no TTS engine, or engine disabled: "No voice engine found" message, no crash                                           |                              |
| 14  | Engine that does not support Arabic: the not-supported message                                                                     |                              |
| 15  | Protected pattern (FLAG_SECURE on): the voice reads normally                                                                       |                              |
| 16  | TalkBack on: the voice reader controls are reachable and labelled; note interaction with TalkBack speech                           |                              |
| 17  | Incoming call or another app taking audio focus pauses the voice; Play continues afterwards                                        |                              |
| 18  | Unplugging wired headphones or disconnecting Bluetooth audio pauses the voice                                                      |                              |
| 19  | Home button, 10 seconds, return: the voice continues or is paused as designed; after 3+ minutes in the background it is paused     |                              |
| 20  | Screen off while reading: note whether it keeps reading across paragraphs (expected limitation without a foreground service)       |                              |
| 21  | Leaving the reader (back, another tab) stops the voice and clears the highlight                                                    |                              |
| 22  | Rotate the phone and change the font size while listening: the highlight stays on the right paragraph                              |                              |
| 23  | Sleep timer pauses the voice after the chosen time                                                                                 |                              |
| 24  | Android 11+ `<queries>` entry present in the built manifest; the engine is found on Android 11, 13 and 14                          |                              |
| 25  | A very long paragraph (above 4000 characters) is read completely                                                                   |                              |
| 26  | The status line says "Android voice" in the APK and "Browser voice (preview)" in a browser                                         |                              |

## C. Secure session: staying signed in (21 steps)

| #   | Check                                                                                                                                                            | Result (PASS / FAIL / notes) |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| 1   | Sign in, swipe the app away from recents, reopen: the splash shows, then the signed-in home. No password asked.                                                  |                              |
| 2   | Same after the phone is rebooted and unlocked once.                                                                                                              |                              |
| 3   | Settings notice shows the "secure storage ... not verified" line (not the "memory" line): `isAvailable()` is true on this device.                                |                              |
| 4   | Sign out, kill the app, reopen: signed out. Inspect (rooted or debuggable build only): the preference file has no `session` entry.                               |                              |
| 5   | Sign in, let the access token expire (15 min), open a screen: one refresh, the screen loads, the app is still signed in after a restart.                         |                              |
| 6   | Open Library, Notebook and Notifications together after waiting 15 min: one `/auth/refresh` in the server log, all three load.                                   |                              |
| 7   | Airplane mode, kill the app, reopen: splash, then "You are offline" with Try again; the reader is NOT signed out; turn the network on, tap Try again: signed in. |                              |
| 8   | Staging returns 503 (or the Worker is stopped) at start-up: same as 7.                                                                                           |                              |
| 9   | Revoke the session on the server (or let the refresh token expire), reopen: sign-in opens once with the session-expired notice; reopen again: sign-in, no loop.  |                              |
| 10  | Sign in as A, create a note draft and open Library; sign out; sign in as B: no A notes, draft, favourites or library items appear.                               |                              |
| 11  | Sign in as A, go to the sign-in screen without signing out and sign in as B: same as 10.                                                                         |                              |
| 12  | Delete the account: signed out, home screen; reopen the app: signed out, the old token is not accepted.                                                          |                              |
| 13  | Settings > Apps > Clear data: reopen: signed out, no crash, signing in works again (new key is created).                                                         |                              |
| 14  | Uninstall and reinstall: signed out; no crash.                                                                                                                   |                              |
| 15  | Change or remove the screen lock, reopen: still signed in or, if the device invalidated the key, signed out without a crash.                                     |                              |
| 16  | `adb shell run-as` on a debug build: the file `shared_prefs/amigurumi_secure_session.xml` holds only `v1.`-prefixed ciphertext, no readable token.               |                              |
| 17  | `adb backup` / device-to-device transfer: the file is not included (`allowBackup=false`).                                                                        |                              |
| 18  | Kill the app (force stop) during a refresh several times in a row: record how often the next start signs out (the rotation window).                              |                              |
| 19  | A StrongBox device and a device without StrongBox both start and restore.                                                                                        |                              |
| 20  | Arabic and English: the splash, the offline error state and the sign-in notice read correctly and mirror in RTL.                                                 |                              |
| 21  | `adb logcat` over a full sign-in, restart and sign-out: no token, no stored value and no Keystore message appears in any line.                                   |                              |

## What to send back

The filled checklist, the device and Android version, and for every FAIL: what you did, what you expected, what happened, and a
screen recording or photo of the phone (not of a protected pattern). A FAIL on rows S4, S5, S9 or A1 to A10 is the first
priority.
