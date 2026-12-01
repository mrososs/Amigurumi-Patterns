# Test report (client demo 0.9.0-demo)

Date 2026-12-01, commit `7f81645`. The full report with commands and findings is `docs/integration/E2E-TEST-REPORT.md`. This page is the summary for this delivery.

## Read this first

|                                                                                    | Status                                                                                                                              |
| ---------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| Tests against the **staging** server with the new backend and the imported content | **NOT RUN.** Staging runs the previous backend until the project owner runs the release command. This report is updated afterwards. |
| Tests on an **Android phone or emulator**                                          | **NOT RUN.** No emulator can run on the development PC (hardware virtualisation is off in its firmware) and no phone was attached.  |

Everything marked "passed" below ran against the **real server code and a real database on the development PC**, driven in a real browser (Microsoft Edge), with the same web code that is inside the APK. It is strong evidence for the web behaviour and the server. It is **not** evidence for anything that only exists on Android.

## What passed

| Test                                                                                                                                                                                                                                                                                      | Result                                               |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| Automated unit and component tests, 11 packages                                                                                                                                                                                                                                           | 1,757 passed, 0 failed                               |
| Format, lint, type check, build, API contract file up to date                                                                                                                                                                                                                             | all passed                                           |
| App journeys against the real local server, Arabic and English: sign up, read, save, highlight, sticky note, progress, restart and sign in again, other readers cannot see them                                                                                                           | passed                                               |
| **My Notebook** 18-step workflow, Arabic and English: create, edit, pin, search, categorise, archive, restore, delete, persistence after restart and sign-in, privacy between readers, account deletion                                                                                   | passed                                               |
| **Dashboard publishing journey**, Arabic and English: sign in, upload cover, create article in the editor, save draft, preview, publish, read in the app, favourite, highlight, sticky note, edit with conflict, unpublish, archive; expired session, double submit and server-down cases | passed (8 tests)                                     |
| All 101 server operations called over HTTP with the answers checked against the contract                                                                                                                                                                                                  | 101 of 101, 0 unexpected                             |
| Visual checks at phone and desktop sizes in both languages                                                                                                                                                                                                                                | passed; screenshots in `screenshots/` when populated |

## What was fixed because of testing

Admin sign-in failed against the real server (the session cookie was dropped); stale lists in the dashboard; "keep mine" gave no feedback; the "My Notebook" tab label broke mid-word; "prototype" and "simulated" notices and fake ads showed against a real server; the first release builds would have shipped the private photo folder; takedowns were cached for a minute. All fixed and re-tested. Details: `docs/integration/INTEGRATION-STATUS.md`.

## Not tested (and why)

| Area                                                                                          | Why                                                                  |
| --------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| Screenshot protection, voice reader, splash, icon, real WebView layout, rotation, back button | needs an Android device                                              |
| Staying signed in after closing the app                                                       | not built: you sign in again each time (session kept in memory only) |
| Email delivery, push, ads                                                                     | no provider accounts, not in this demo                               |
| Imported content on staging                                                                   | imported after the release                                           |
| Screen-reader accessibility, low-end phones, other browsers                                   | not done                                                             |

## Screenshots

The populated Arabic and English app screenshots and the dashboard screenshots are taken from the staging server after the release, so they show the real imported patterns and photographs. They live in `client-demo/screenshots/` (`mobile-ar`, `mobile-en`, `dashboard`) and are **not committed to git** because they show client photographs. Until then, the synthetic-content screenshots from the test runs are in `tests/e2e/screenshots/` (also not committed).
