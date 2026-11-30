# Authentication

Implements `docs/integration/AUTH-FLOW.md`. Two separate identity systems.

## Better Auth: compatibility verified

Better Auth 1.7.29 runs on Workers with `nodejs_compat`, the Drizzle adapter (`provider: 'sqlite'`) and D1. Verified by 128 workerd tests (register, sign-in, reset, verification, deletion all pass). Configuration notes:

- Tables: `users`, `sessions`, `accounts`, `verifications` (our schema, mapped with `modelName`); ids generated with our UUIDv7 (`advanced.database.generateId`).
- `transaction: false` (D1 has no interactive transactions).
- Additional user fields: `locale` (input), `status` and `avatarMediaId` (server-controlled, not settable at sign-up).
- Better Auth's own rate limiter is off; our D1 limiter is used.
- Its HTTP surface is **not exposed** except `GET /api/v1/_ba/verify-email` (everything else under `_ba` is `404`). All other flows call `auth.api.*` server-side from our contract routes.
- It is created per request and only on routes that need it, to keep CPU low.

## Reader (mobile)

```
POST /auth/register | /auth/login  → { user, tokens }
  Better Auth creates/validates the account and session; we add:
  accessToken  = HS256 JWT, 15 min, claims iss, aud, sub (user id), sid (session id), iat, exp
  refreshToken = 256-bit random, shown once, stored as SHA-256 in refresh_tokens (family = session id)
POST /auth/refresh → rotation: the token is consumed with a conditional UPDATE (used_at IS NULL);
                     replaying a used token deletes the whole session (every device token of that family)
POST /auth/logout  → deletes the session; the still-unexpired JWT stops working at once
```

Every request re-reads the session row and the user's `status`, so logout, revocation, suspension and deletion are immediate. The JWT's algorithm is pinned (`alg` header must equal HS256; `none`/RS tricks are rejected). `iss`/`aud` are checked, `exp` is enforced.

Sessions slide for 30 days on refresh. The mobile app keeps the refresh token in native secure storage and the access token in memory (AUTH-FLOW.md); the API never sets cookies for readers.

| Flow               | Behaviour                                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Register           | email + password (10–128 chars) + terms; duplicate email → `409`; sends a verification email (outbox)                                                                                    |
| Email verification | **Sent but not required** (`requireEmailVerification: false`) so a reader can start reading immediately; `emailVerifiedAt` shows the state. Link: `GET /api/v1/_ba/verify-email?token=…` |
| Login              | wrong password and unknown email return the same `401` and message; rate-limited per IP and per account                                                                                  |
| Forgot password    | always `200`; mail only for real accounts; token valid 30 min                                                                                                                            |
| Reset password     | single-use token; **revokes every session** of the account                                                                                                                               |
| Sessions           | `GET /me/sessions`, `DELETE /me/sessions/{id}` (own only)                                                                                                                                |
| Account deletion   | `DELETE /me`: user + accounts + sessions + all private data via cascades                                                                                                                 |
| Suspension         | `status = suspended` → `403` everywhere, refresh fails, owner action also deletes sessions                                                                                               |

## Administrator (dashboard)

`admin_users` are separate from readers. `POST /admin/auth/login` verifies the password (constant-time, dummy hash for unknown emails to equalise timing), creates a session and sets `__Host-amg_admin` (opaque 256-bit value; **only its HMAC-SHA256 with `ADMIN_SESSION_PEPPER` is stored**): `HttpOnly; Secure; SameSite=Strict; Path=/`, no `Domain`. Idle timeout 8 h, absolute 7 days. The role is read from the database on every request. Logout revokes the row. Mutations need the `X-Amigurumi-Client: admin` header and an allow-listed `Origin` (CSRF). Account lock: 5 failures / 15 min per IP and per email.

Roles: `owner` (everything), `editor` (content, media, taxonomy, broadcasts), `analyst` (read + analytics). Matrix: `docs/integration/API-CONTRACT.md`. The last active owner can never be demoted or disabled.

Admins are created by an owner (`POST /admin/admins`, temporary password via the email adapter) or with `apps/api/scripts/create-admin-sql.ts`. There is no public admin registration and **no admin password-change route in the contract yet** (see BACKEND-HANDOFF, proposals).

## Passwords: limitation to read

Passwords use **PBKDF2-SHA256 with 100 000 iterations** (per-user 16-byte salt, NFKC-normalised, constant-time compare, format `pbkdf2-sha256$iter$salt$hash`, iteration count stored per hash). 100 000 is the **maximum the Workers runtime allows**, and a JavaScript scrypt/Argon2id would exceed the Workers Free 10 ms CPU limit. It is below the current OWASP guidance for PBKDF2 (600 000). Compensating controls: strict per-IP and per-account rate limits, lockout, no password in logs. Upgrade path: Argon2id on Workers Paid (hash format already versioned; verify old hashes and rehash on login). Using Better Auth's default scrypt was rejected for the CPU reason.

## Secrets

`JWT_SIGNING_KEY`, `ADMIN_SESSION_PEPPER`, `BETTER_AUTH_SECRET`: min 32/16/32 characters (validated at start-up), unique per environment, Wrangler secrets in staging/production, `.dev.vars` (git-ignored) locally. Never logged, never in `vars`.

## Email

Only the `outbox` adapter exists: messages go to the `email_outbox` table; nothing is sent. A provider and an authorised test recipient must be approved first. The one-time links are stored there, so in staging the outbox is readable by anyone with database access: use test accounts only.

## Update 2 (2026-12-01)

- **Password hashing:** PBKDF2-SHA256, 100 000 iterations (Workers maximum), pre-hashed with an HMAC **pepper** (`PASSWORD_PEPPER` secret). Stored format `pbkdf2-sha256-p1$<iterations>$<salt>$<hash>`. Hashes without the pepper (`pbkdf2-sha256$…`, e.g. from the bootstrap command) still verify and are re-written in the peppered format on the next successful sign-in. Unicode is normalised before hashing. Rotating the pepper invalidates every password (everyone must reset), so treat it like the database.
- **Minimum password length:** 10 for readers. The bootstrap administrator password needs 12+.
- **Refresh rotation:** each refresh token is single use. A second use within 5 s of the first (a retry after a lost response) answers `409`; the client must wait for the first call's result and retry with the new token once. A reuse after that window is treated as theft: the whole session family is revoked and the reader signs in again. Clients must **serialise** refreshes.
- **Email verification:** `POST /auth/verify-email {token}` and `POST /me/email-verification` (resend). The email contains `${APP_BASE_URL}/verify-email?token=…`, which the app opens as a deep link and posts to the API. `User.emailVerifiedAt` is the real time of verification. Reading the app does not require verification.
- **Admin password change:** `POST /admin/auth/change-password` (current password required). A forgotten owner password is reset with `pnpm admin:bootstrap -- --staging --reset-password`.
- **Avatar:** `PUT/GET/DELETE /me/avatar` (private; owner only; removed with the account).

### Initial owner (staging)

```powershell
pnpm --filter @amigurumi/api admin:bootstrap -- --staging                      # create
pnpm --filter @amigurumi/api admin:bootstrap -- --staging --reset-password     # later password change / recovery
```

It asks for the email and name, then the password **hidden, twice**. Nothing is read from arguments or environment, it refuses to run without a terminal, only a salted hash is written (to a mode-0600 temporary SQL file deleted immediately), and afterwards it verifies `role = owner`, `status = active`, and optionally signs in through the API and checks owner-only access. Staging mode uses **your own `wrangler login`**; the command never accepts or stores an API token. `--local` targets the local database. Production is deliberately not supported.

### Mobile and browser origins

- Capacitor Android (`https://localhost`) and iOS (`capacitor://localhost`) are in `ALLOWED_ORIGINS` (public API, bearer tokens, no cookies). `http://localhost` without a port, look-alike hosts and `null` are not.
- The dashboard origin belongs in `ADMIN_ALLOWED_ORIGINS` only. Deploy the dashboard behind `infrastructure/cloudflare/admin-proxy` so the browser sees one origin (the `__Host-` SameSite=Strict cookie cannot cross `workers.dev` subdomains), and add that origin to `ADMIN_ALLOWED_ORIGINS`.

### Account deletion

`DELETE /me` removes the user and, by cascade, sessions, tokens, favourites, progress, highlights, notes, reminders, notification rows, devices, preferences and the avatar (row and R2 object). Verified by tests, including that another reader's data is untouched.
