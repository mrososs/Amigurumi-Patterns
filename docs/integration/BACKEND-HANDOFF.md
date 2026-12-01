# Backend handoff to the frontend session

Written 2026-12-01 on `feat/cloudflare-backend`. **Read the status table first: it separates what is only proven locally from what is proven on staging.**

## 0. Status at a glance

| Status                               | What                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Implemented and tested locally**   | all 93 operations of the contract (updates 1 and 2 included); `licenseStatus`, `favorited`, `Category.cover`; media bytes upload/delivery with metadata stripping and `ETag`/`304`; avatars; archive; settings and featured patterns; admin password change; email verification; peppered password hashing; refresh-rotation grace; staging-only rate-limit scaling; owner bootstrap command; same-origin admin proxy Worker; Resend, FCM and reminder code (disabled); local backup drill. **341 automated tests pass** (18 article-schema, 68 contracts, 7 admin-proxy, 248 API in workerd). |
| **Deployed and verified on staging** | the **previous** version only (2026-11-30): D1 + migration `0000`, private R2, Worker, secrets, cron registered, **65/65 live smoke checks**. **None of the work in this handoff's first row is deployed.** Staging still runs the old code and old schema.                                                                                                                                                                                                                                                                                                                                    |
| **External configuration required**  | deployment with newly authorised credentials (your own `wrangler login`); `PASSWORD_PEPPER` secret; migration `0001`; `ADMIN_ALLOWED_ORIGINS`; a Resend account, verified sender and approved test recipients; a Firebase project and service account; the Android app for push; a Workers plan decision.                                                                                                                                                                                                                                                                                      |
| **Production release blockers**      | listed in section 9. Production is not provisioned and nothing was deployed to it.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |

Not merged by me, as instructed: PR #3, PR #4, PR #1 and PR #2 are open drafts.

## 1. Contract acknowledgement

| PR                                                                                                     | Content                                                                                                                                                                                                            | Backend state                                                                                       |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------- |
| [#3](https://github.com/mrososs/Amigurumi-Patterns/pull/3) (update 1, from the frontend session)       | optional `MediaRef.licenseStatus`, `PatternDetail.favorited`, `Category.cover`; designer/source URLs `http`/`https` only; generic `ListResult`                                                                     | **acknowledged and implemented** (section 2). Ack recorded in `CONTRACT-CHANGELOG.md` and on the PR |
| [#4](https://github.com/mrososs/Amigurumi-Patterns/pull/4) (update 2, from the backend, stacked on #3) | 12 new operations (section 3): media bytes, avatar, email verification, archive, admin settings, featured patterns, admin password change; `emailVerifiedAt` stays, now a real timestamp; refresh may answer `409` | implemented; the frontend session has been asked to review                                          |

Intended merge order: **#3, then #4, then #1.** I have not merged anything. Strict response schemas mean **clients that accept the new optional fields must ship before the server that emits them** (`CONTRACT-CHANGELOG.md`, "Deployment order"). `compat-update-1.test.ts` proves both directions (new clients accept old payloads; an old strict client rejects the new fields, which is why the order matters).

## 2. New fields, server behaviour

| Field                           | Behaviour                                                                                                                                                                                                                                                                              |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MediaRef.licenseStatus`        | the **stored** licence of the asset. Never assumed confirmed: `pending-confirmation` and `blocked` are reported as such.                                                                                                                                                               |
| `PatternDetail.favorited`       | only for the signed-in reader, about that reader; **omitted** for anonymous requests. Personalised responses are `private, no-store` with `Vary: Authorization, Cookie`; anonymous responses stay public and cacheable, so no reader's state can leak through a shared cache (tested). |
| `Category.cover`                | the category's cover image, resolved for all categories in one query (no N+1), only when the asset is ready; `null` when none.                                                                                                                                                         |
| `designer.url`, `credits[].url` | `http`/`https` only. Existing staging data was checked beforehand: 4 patterns, nothing else stored.                                                                                                                                                                                    |

Publication is enforced on the server: a `blocked` licence can never be published; production additionally requires `confirmed`. First publication is claimed atomically (no duplicate notifications under concurrency).

## 3. Additional endpoint contracts (update 2, base `/api/v1`)

| Operation                                           | Route                                   | Notes                                                                                                                                             |
| --------------------------------------------------- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `verifyEmail`                                       | `POST /auth/verify-email {token}`       | public; idempotent (a repeat does not move the timestamp); failure is `400 validation_failed` with `details[0] = {path:"token", message:"expired" | "invalid"}` |
| `resendVerification`                                | `POST /me/email-verification`           | reader; rate limited                                                                                                                              |
| `uploadMyAvatar` / `getMyAvatar` / `deleteMyAvatar` | `PUT/GET/DELETE /me/avatar`             | raw image bytes (`image/jpeg`, `image/png`, `image/webp`, max 2 MB); private to the owner; `PATCH /me {avatarMediaId:null}` also removes it       |
| `getMedia`                                          | `GET /media/{id}`                       | the URL in every `MediaRef.variants[].url`; `ETag`/`If-None-Match` → `304`; public only while published                                           |
| `adminUploadMediaContent`                           | `PUT /admin/media/uploads/{id}/content` | the `uploadUrl` from `adminCreateMediaUpload`; raw bytes, **no cookie**, signed, 10 minutes                                                       |
| `adminChangePassword`                               | `POST /admin/auth/change-password`      | current password required; other sessions end                                                                                                     |
| `adminArchivePattern`                               | `POST /admin/patterns/{id}/archive`     | withdraws from the public catalogue immediately                                                                                                   |
| `adminGetSettings` / `adminUpdateSettings`          | `GET/PATCH /admin/settings`             | owner/editor                                                                                                                                      |
| `adminSetFeaturedPatterns`                          | `PUT /admin/featured-patterns`          | published patterns only; the order given is the order shown on `/home`                                                                            |
| `adminGetMedia`                                     | `GET /admin/media/{id}`                 | any administrator; finished assets only (unfinished uploads are `404`); returns the same `MediaAsset` as the list (licence, usage count)          |
| `refresh`                                           | `POST /auth/refresh`                    | may now answer **`409`**: a concurrent second use within 5 s. Wait for the first refresh, retry once                                              |

Not in the contract (infrastructure): `GET /health`, `GET /ready`.

## 4. Compatibility test results

- `packages/contracts`: 68 tests, including `compat-update-1.test.ts` (new strict client accepts old payloads; old strict client rejects new optional fields) and `contract-update-2.test.ts`.
- `pnpm contracts:check`: `openapi.yaml` is up to date.
- API: every response is validated against its contract schema in local/test runs; a test fails if an operation has no handler.
- **Not tested:** the real mobile or dashboard clients against the new server (they live in the frontend session); staging against the new server (not deployed).

## 5. Database migrations

| Environment | State                                                                                                                                                                                 |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local       | `0000_init.sql` and `0001_email_verified_avatars_push.sql` applied (tests apply both; a test asserts exactly 2)                                                                       |
| Staging     | **only `0000`**. `0001` must be applied **before** the new Worker is deployed. It is additive: `users.email_verified_at`, `user_avatars`, `devices.token_ciphertext`, `reminder_runs` |
| Production  | none                                                                                                                                                                                  |

Details: `docs/backend/DATABASE-SCHEMA.md`.

## 6. Deployment changes (for whoever deploys, using their own shell)

New secret **`PASSWORD_PEPPER`** (required outside local); new vars `ADMIN_ALLOWED_ORIGINS`, `RATE_LIMIT_MULTIPLIER` (staging `5`, production must be `1`), `EMAIL_MODE`, `EMAIL_DELIVERY_ENABLED`, `PUSH_DELIVERY_ENABLED` (both off); optional later: `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_ALLOWED_RECIPIENTS`, `FCM_SERVICE_ACCOUNT`, `PUSH_TOKEN_KEY`. Procedure and order: `docs/infrastructure/DEPLOYMENT-GUIDE.md`, "Deploying the update". The admin dashboard should be served through `infrastructure/cloudflare/admin-proxy` (same origin as the API). The previously shared API token was **not** used for anything in this work and has been removed from the shell.

## 6a. Local run (use this now)

```powershell
cd D:\projects\amigurumi-wt\backend
pnpm install
copy apps\api\.dev.vars.example apps\api\.dev.vars   # set the secrets to any random strings (PASSWORD_PEPPER is optional locally)
pnpm --filter @amigurumi/api db:migrate:local
pnpm --filter @amigurumi/api db:seed:local            # also writes two synthetic cover images to the local R2
pnpm --filter @amigurumi/api dev                      # http://localhost:8787
```

If you seeded earlier, delete `apps\api\.wrangler` and seed again to get the cover images and migration `0001`. Frontend: `VITE_API_MODE=local`, `VITE_API_BASE_URL=http://localhost:8787`. Local-only administrators (`owner@`, `editor@`, `analyst@example.test`, password `Synthetic-Admin-Pass-1`). Cover URLs now return real PNGs (`public, no-cache`, `ETag`); the draft pattern's image is `404` to the public and readable by an administrator.

## 7. Staging

URL: **`https://amigurumi-api-staging.amigurumi-patterns.workers.dev`** (old code, see section 0). It has synthetic data only and **no administrator accounts**; the owner creates theirs with `pnpm --filter @amigurumi/api admin:bootstrap -- --staging` (hidden password, verified afterwards; `docs/backend/AUTHENTICATION.md`). Reliability findings and the read-only account audit: `docs/infrastructure/STAGING-RELIABILITY.md`.

## 8. Test results

| Check                                                      | Result                                                                                                                                                                                                      |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm check` (format, lint, typecheck, all tests, OpenAPI) | passes; **341 tests**                                                                                                                                                                                       |
| API workerd suites (16 files, 248 tests)                   | smoke, migrations, auth, catalog, library, admin, media, security, engagement, image-clean, update1, update2, concurrency, bootstrap, auth-integration, delivery                                            |
| Ownership isolation and privacy                            | reader A cannot read, change or delete reader B's notes, favourites, progress, reminders, avatar; no admin route exposes them                                                                               |
| Media permissions                                          | draft media `404` to the public, readable by admins with `private, no-store`; unpublish takes effect on the next request; in-use media cannot be deleted; EXIF/GPS and text chunks absent from stored files |
| Admin auth                                                 | cookie attributes, CSRF (header + Origin), foreign Origin refused even with the header, app origins cannot drive admin, role read from the database each request, change-password ends other sessions       |
| Publication lifecycle                                      | draft → scheduled → published → archived; blocked licence refused; stale revision `409`; concurrent publish/save/register correct                                                                           |
| Scheduled publishing                                       | **real** local cron execution (`wrangler dev --test-scheduled`): published, one notification, idempotent. **Not yet observed on Cloudflare**                                                                |
| Backup and restore                                         | local drill 35/35 tables identical; found that raw `d1 export` needs `dump-order.mjs` before import                                                                                                         |
| Live staging smoke                                         | 65/65, **old code only**; the script now feature-detects update-2 checks and never clears rate limits                                                                                                       |
| Not done                                                   | load test; real email/push delivery; Workers CPU under sustained load; staging restore drill; staging cron observation; browser/device tests against this backend                                           |

## 9. Production blockers (actual)

1. Deploy to staging and re-run the live smoke test with update 2 (nothing of update 2 is proven on Cloudflare yet).
2. Workers plan: Free has a 10 ms CPU limit and PBKDF2 at 100 000 iterations is close to it. Load-test, or move to Workers Paid (not activated).
3. Real email: a verified sender, `RESEND_API_KEY`, approved test recipients. Until then **verification and reset emails are only queued in `email_outbox`; the app must say email is not sent yet** (it must not show "check your inbox" as if it were).
4. Real push: Firebase project, service account, device test. Until then reminders are **local notifications** scheduled by the app; the server-side reminder scheduler and push dispatch run only when `PUSH_DELIVERY_ENABLED=true`.
5. Production resources (D1, R2, Worker, secrets, domain, WAF/bot rules, origins) are not created.
6. Licence confirmation of every pattern and image before publication (the server enforces `confirmed` in production).
7. Backups beyond Time Travel; staging restore drill.
8. Independent security review, dependency audit, legal review of privacy/deletion wording; monitoring and alerts.

Full control list: `docs/backend/SECURITY-REVIEW.md`.

## 10. Known limitations

1. Single image variant per asset. The recommended no-cost optimisation is client-side resizing in the dashboard (`docs/backend/MEDIA.md`).
2. Search is a normalised substring scan (no FTS yet).
3. The seeded staging covers are still rows without files; local seeding now creates real synthetic images.
4. Bulk admin actions are deferred by decision.
5. Articles that readers annotated can be edited freely; the server never rewrites anchors (clients resolve them with `@amigurumi/article-schema`).
6. Passwords are PBKDF2 at the Workers maximum (100 000) plus the pepper, below OWASP's 600 000 without it.

## 11. Frontend integration instructions

1. **Order of work:** merge #3 and #4 after review; ship clients that accept `licenseStatus`, `favorited`, `Category.cover` first; only then point them at a server that emits them (a strict client rejects unknown fields).
2. **Mobile origin:** Capacitor `https://localhost` / `capacitor://localhost`, bearer tokens only, no cookies. Do not expect admin routes to work from the app.
3. **Refresh:** serialise refreshes. On `409` from `/auth/refresh`, wait for the in-flight refresh and retry once with the new token. On `401`, sign out.
4. **Dashboard:** call the API on **its own origin** (`/api/v1/...`) behind the admin proxy; send `credentials: 'include'` and `X-Amigurumi-Client: admin` on every non-GET admin call; the dashboard origin must be in `ADMIN_ALLOWED_ORIGINS`. Locally `http://localhost:4200` works directly.
5. **Favourites:** show the state from `PatternDetail.favorited` when present; absent means "unknown/anonymous", not "false".
6. **Licence:** render `licenseStatus` honestly; never display a missing or `pending-confirmation` licence as confirmed.
7. **Email verification:** open `${APP_BASE_URL}/verify-email?token=…` as a deep link, post the token to `/auth/verify-email`, then refresh the user. Show an accurate state while email delivery is disabled (section 9, item 3).
8. **Password:** minimum 10 characters. **Products:** every pattern is free; there is no price, payment or paid filter in this API.
9. **Avatars:** `PUT /me/avatar` with the raw file, show it from `GET /me/avatar` with the bearer token (it is private; it is not an `<img src>` public URL); `DELETE /me/avatar` to remove.
10. **Mock adapter parity:** unknown or foreign ids → `404`; admin writes need the CSRF header; stale `expectedRevision` → `409 revision_conflict`; suspended reader → `403`; upload `PUT` carries raw bytes; unpublished media → `404` publicly.
11. **Reminders:** keep scheduling them locally on the device. Server-side reminder pushes exist but are off.
12. After pulling, run `pnpm install`; never hand-merge `pnpm-lock.yaml`. Windows note: `curl` (Schannel) fails the TLS handshake with `workers.dev` on this machine; use Node `fetch` or a browser.
