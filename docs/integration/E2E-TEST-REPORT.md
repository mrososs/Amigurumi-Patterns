# End-to-end test report

Date 2026-12-01, commit `7f81645` on `feat/integration`. Windows 11, Node 26 locally (CI uses Node 24), Microsoft Edge driven by Playwright.

## Summary

| Layer                                                                               | Result                                                                                                                  | Where it ran                                                                                        |
| ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Unit and component tests                                                            | 1,757 passed, 0 failed                                                                                                  | in-process                                                                                          |
| Playwright, mock API, 4 CI projects                                                 | 14 passed                                                                                                               | dev servers + in-browser mock                                                                       |
| Playwright, **live local Worker**, reader journey                                   | AR passed, EN passed                                                                                                    | real Worker + real D1, mobile 390x844                                                               |
| Playwright, **live local Worker**, My Notebook (18 steps)                           | AR passed, EN passed                                                                                                    | real Worker + real D1                                                                               |
| Playwright, **live local Worker**, admin publishing journey                         | 8 passed (AR 4, EN 4)                                                                                                   | real Worker + real D1, dashboard 1440x1000 and mobile 390x844                                       |
| Live API sweep (all operations)                                                     | 101 of 101 exercised, 0 unexpected                                                                                      | real Worker + real D1                                                                               |
| **Staging** (current backend)                                                       | **NOT RUN**                                                                                                             | staging still runs the previous backend until the owner runs the release command                    |
| **Android device or emulator**                                                      | **NOT RUN**                                                                                                             | no emulator can run here (hardware virtualisation is off in the firmware) and no phone was attached |
| Visual QA at the six agreed viewports (360, 390, 412, 430, 1280, 1440) in AR and EN | passed in the mock matrix (36 tests, run earlier on the foundation branch); only 390 and 1280 re-run on the merged tree | in-browser mock                                                                                     |

## Unit and component tests (1,757)

| Package                                  | Tests |
| ---------------------------------------- | ----- |
| `@amigurumi/mobile`                      | 576   |
| `@amigurumi/admin`                       | 390   |
| `@amigurumi/api` (Worker, in-process D1) | 281   |
| `@amigurumi/api-client`                  | 269   |
| `@amigurumi/contracts`                   | 91    |
| `@amigurumi/ui`                          | 90    |
| `@amigurumi/article-schema`              | 18    |
| `@amigurumi/article-renderer`            | 15    |
| `@amigurumi/design-tokens`               | 11    |
| `@amigurumi/localization`                | 9     |
| `@amigurumi/admin-proxy`                 | 7     |

`pnpm check` (format, lint, typecheck, tests, contracts) passes locally in about 3 minutes; `pnpm build` passes. Lint needs a larger heap than Node's default on this repository, so the `lint` script sets 8 GB.

## Live suites against the real Worker

Run with `E2E_TARGET=local` (Worker on `http://localhost:8788`, local D1). Each suite creates its own readers and rows and removes them; the admin spec asserts that the public lists equal their initial snapshot afterwards. Local rate limits are cleared by the specs (login 5 per 15 minutes per IP, registration 5 per hour); this is a no-op on staging.

```powershell
cd tests\e2e
$env:E2E_TARGET = 'local'; $env:E2E_CHANNEL = 'msedge'
pnpm exec playwright test -c playwright.live.config.ts                       # all live specs
pnpm exec tsx scripts/live-api-sweep.ts out.json                              # all operations
pnpm exec tsx scripts/build-coverage-matrix.ts --local out.json               # regenerates API-COVERAGE-MATRIX.md
```

### Reader journey (`specs/live/reader-journey.spec.ts`, AR and EN)

Register through the UI, read an article, save, highlight, add a sticky note, scroll, reload (tokens are memory-only), sign in again, everything returns; a second reader gets 404 on those notes; invalid credentials show the translated error.

### My Notebook (`specs/live/reader-notebook.spec.ts`, AR and EN, 18 steps)

Notebook tab present (five tabs); create a delivery note with due date and reminder; create a shopping checklist; complete an item; pin; search; edit; reload; persisted from the server; sign out and in; a second reader sees nothing (UI and API); archive; archived list; restore; delete with confirmation; gone for good; account deletion removes the notebook (login and token fail afterwards). Screenshots: `tests/e2e/screenshots/live-reader-{ar,en}/notebook-*.png`.

### Admin publishing journey (`specs/live/admin-publishing.spec.ts`, AR and EN)

Admin sign-in; create a category; upload a cover through the media library with licence and alt text; new pattern in the Tiptap editor (headings, bullet list, numbered rows with stitch counts, inline image with caption, callout, table); save draft (public API 404, absent from home and lists); live preview equals the preview page; publish; on mobile (fresh guest context): discovery on Home and Explore, article renders, font size and sepia, contents sheet, in-article search; a fresh reader saves, highlights, adds a note, reloads, signs in again and it all returns; admin edits a row (second revision): the annotation on unchanged text renders exactly and the annotation on changed text shows "Location changed"; a revision conflict created behind the editor's back opens the conflict dialog and "keep mine" saves on top; unpublish: public 404, gone from Home and Explore, reader notes remain; archive and restore; cleanup. Three robustness tests per language: expired session, double submission, backend unavailable (503). 21 screenshots per language in `tests/e2e/screenshots/live-admin-{ar,en}/`.

### API sweep (`scripts/live-api-sweep.ts`)

101 operations, 122 calls, every response validated against the strict contract schema, documented error statuses checked (400, 401, 404, 409, 415). Two operations need local seeding that the API cannot do (a notification, a free ad slot); see `CONTRACT-COMPATIBILITY.md`. Per-operation result: `API-COVERAGE-MATRIX.md`.

## Findings from the runs

| #   | Finding                                                                                                  | Status                                                                                 |
| --- | -------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| 1   | Admin login failed against the real API (cookie dropped)                                                 | fixed                                                                                  |
| 2   | Stale dashboard lists from the browser cache                                                             | fixed                                                                                  |
| 3   | "Keep mine" gave no feedback                                                                             | fixed                                                                                  |
| 4   | Catalogue GETs cached 60 s, takedown lagged                                                              | fixed by Track B, merged                                                               |
| 5   | "My Notebook" tab label broke mid-word                                                                   | fixed                                                                                  |
| 6   | The Notebook list keeps the "Archived" view the reader chose while they stay in the app session          | by design (kept in memory), the spec switches back to Active                           |
| 7   | In Edge the sign-in password field shows two reveal icons (the browser's own next to the app's)          | cosmetic; seen only in Edge in a screenshot, not checked in Android WebView; not fixed |
| 8   | `adminCreateAdPlacement` documents only 201 but answers 409 for a duplicate slot                         | contract note for the next update                                                      |
| 9   | `GET /me/favorites` omits withdrawn patterns, so the "unavailable" saved card cannot be triggered online | decided with Track B, documented                                                       |
| 10  | Playwright `animations: 'disabled'` screenshots cancel an open Ionic sheet animation                     | test helper note, not an app defect                                                    |

## Not covered, stated plainly

- **Android.** Screenshot protection, the voice reader, splash, icon, installed name, real WebView layout, rotation, recents thumbnail, copy and share behaviour: none has been run on Android. The 12-step and 26-step device checklists in `docs/development/NATIVE-CONTENT-PROTECTION.md` and `NATIVE-TEXT-TO-SPEECH.md` are all `NOT RUN`.
- **Staging** with the current backend and with the imported content.
- **Real content at scale**: the live runs use synthetic content created by the tests; the imported patterns exist only on staging after the release.
- **Browsers other than Edge/Chromium**, and the dark and sepia themes at all viewports.
- **Accessibility** beyond the checks in the component tests (no screen-reader pass).
- **Load and rate-limit behaviour** beyond the registration and login limits seen during the runs.
