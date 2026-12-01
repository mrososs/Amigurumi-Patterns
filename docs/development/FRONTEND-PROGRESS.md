# Frontend progress report

Branch `feat/frontend-foundation`. Everything below runs against the **mock API**; nothing has been integrated with the real backend or tested on an Android device.

## Run it

```powershell
pnpm install
pnpm dev:mobile     # http://localhost:8100   (mock API)
pnpm dev:admin      # http://localhost:4200   (mock API)
pnpm dev:design     # http://localhost:6006   (design-system showcase)
pnpm check          # format, lint, typecheck, tests, openapi freshness
pnpm build          # production builds of both apps
pnpm --filter @amigurumi/e2e test:e2e   # Playwright (system Edge/Chrome; see tests/e2e/README.md)
```

Prototype sign-ins (mock only, shown on the login screens in mock mode):

| App       | Account                                             | Password           |
| --------- | --------------------------------------------------- | ------------------ |
| Mobile    | `demo@amigurumi.test`                               | `demo-password-1`  |
| Dashboard | `owner@amigurumi.test` (also `editor@`, `analyst@`) | `admin-password-1` |

The mock keeps state in memory only, so a reload resets it and signs the dashboard out (as the real cookie flow would after expiry).
Photographs are served from the git-ignored `assets-private/` folder (see `docs/design/ASSETS.md`). Without it every image shows a labelled placeholder.

## What exists

| Area                    | State                                                                                                                                                                           |
| ----------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Design tokens           | light, dark, sepia; typography AR/EN; spacing, radii, elevation, breakpoints, safe areas; generated `tokens.css`; AA contrast tested in all themes                              |
| Localization            | Arabic and English catalogues with compile-time and runtime key parity; Arabic plurals and numerals                                                                             |
| Shared article renderer | one renderer for the mobile reader and the dashboard preview; highlights/notes drawn from resolved anchors; escaping and link safety tested                                     |
| API client              | typed per operation from the route table; refresh-and-retry; mock / local / staging switch from `VITE_API_MODE`                                                                 |
| Mock API                | all 80 operations, bilingual fixtures, fault injection                                                                                                                          |
| Design showcase         | tokens, themes, typography, components and states, article renderer, asset register                                                                                             |
| Mobile                  | all 30 designed screens in Arabic RTL and English LTR (reader screens 13-23 are states and overlays of one page)                                                                |
| Dashboard               | login, overview, patterns, editor with live phone preview, publish and delete confirmations, categories and tags, media, users, notifications, analytics, advertising, settings |

## Verified

| Check                               | Result                                                                                                                                                                                                                                                                                              |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit and component tests            | 704 passing (article-schema 18, contracts 19, design-tokens 11, localization 9, article-renderer 15, api-client 160, ui 90, mobile 138, admin 244)                                                                                                                                                  |
| Lint / typecheck / production build | clean                                                                                                                                                                                                                                                                                               |
| Playwright                          | 36 passing: every screen at 360x800, 390x844, 412x915, 430x932 (mobile) and 1280, 1440 (dashboard), each in Arabic and English, with direction checks and a no-horizontal-overflow assertion; plus a real-selection highlight flow and a check that the dashboard exposes no private reader content |
| Screenshots inspected by eye        | home, reader (start, middle, selection, highlight), settings, library, onboarding, dashboard overview and editor, in both languages at several sizes. Not every screen at every size has been inspected individually; the rest is covered by the automated overflow and direction checks            |

A real defect found and fixed during visual QA: Arabic titles clipped by a line clamp on the home hero (a flex child shrinking below its text height).

## Working versus simulated

| Feature                                                                                                          | Status                                                                                                                                                                             |
| ---------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Continuous article reading, contents, appearance (size, spacing, theme), progress restore, bookmarks, completion | **working** against the mock                                                                                                                                                       |
| Highlights and private notes, orphan handling, jump from notes to the passage                                    | **working** against the mock                                                                                                                                                       |
| Mixed Arabic/English rendering, stitch marks, tables, callouts, images                                           | **working**                                                                                                                                                                        |
| Tiptap editor producing the shared schema, revision-conflict handling, publish checklist                         | **working** against the mock                                                                                                                                                       |
| Voice reader                                                                                                     | **simulated** (timer-driven; optional browser speech). UI says so. Native Android TTS is a later task                                                                              |
| Screenshot / copy protection                                                                                     | **interface only**. Web reports `supported:false`; copy is disabled on protected patterns as a deterrent. No fake screenshot blocking. `FLAG_SECURE` is a later device-tested task |
| Push, AdMob, local reminder delivery                                                                             | **interfaces with web fallbacks**. Real plugins are later tasks                                                                                                                    |
| Token storage                                                                                                    | web and mock: memory only. Android: refresh token in a Keystore-backed plugin, **written and unit-tested against fakes, NOT verified on a device** (`NATIVE-SECURE-SESSION.md`)    |
| Media upload                                                                                                     | **simulated** in mock mode (target issued, file not stored)                                                                                                                        |
| Analytics and advertising figures                                                                                | **sample data**, labelled in the UI                                                                                                                                                |
| Android behaviour (safe areas, back button, pull to refresh, 48px targets)                                       | **untested on a device**                                                                                                                                                           |

## Deviations from the design, with reasons

- Password rule is 10 characters (contract), the design says 8.
- Design elements without a contract field were left out rather than faked: the "Free" and "under 30 min" filters, the app-ads switch, bulk actions, import from blog, archive, CSV export, per-reader engagement counts (the last one deliberately, for privacy).
- Dashboard category order uses up/down controls instead of drag.
- Library cards for category tiles borrow a cover from a pattern because categories carry only a media id.

## Known gaps and follow-ups

1. Contract proposals for the backend session: `docs/integration/CONTRACT-PROPOSALS.md` (none applied here).
2. Client photographs are not in the public repository; the register is `docs/design/ASSETS.md`.
3. Mobile main bundle is about 1.4 MB (Ionic). Route chunks are split; further splitting is an optimisation task.
4. Inline ad placeholder inside the reader and a "next pattern" row are not built (optional in the design).
5. No manual "re-attach" action for orphaned notes yet.
6. Visual comparison with the design is by inspection, not pixel diff; the canvas is not rasterised for automatic comparison.
7. CI: an e2e job is configured but has not run on GitHub yet.

## Integrating the backend

1. Backend implements `docs/integration/openapi.yaml` (generated from `packages/contracts`).
2. Run the Worker on `:8787`, then `VITE_API_MODE=local VITE_API_BASE_URL=http://localhost:8787 pnpm dev:mobile` (same for admin).
3. No UI change is needed: components talk to `@amigurumi/api-client`, which swaps its transport. Any mismatch surfaces as a contract-validation error in development (`validateResponses`).
4. Run the Playwright suite against `local` mode on `feat/integration` and fix drift there.
