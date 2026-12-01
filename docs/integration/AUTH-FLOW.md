# Authentication flow

Two separate identity systems share one API and one set of password rules.

|                | Reader (mobile)                                                                                                   | Administrator (dashboard)                 |
| -------------- | ----------------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| Credential     | Access JWT in `Authorization: Bearer`                                                                             | `__Host-amg_admin` cookie                 |
| Lifetime       | Access 15 min, refresh 30 days (rotating)                                                                         | Session 8 h idle / 7 days absolute        |
| Client storage | Refresh token in **native secure storage** (Android Keystore via a Capacitor plugin). Access token in memory only | HttpOnly cookie; JavaScript never sees it |
| Revocation     | Server-side session row, per device                                                                               | Server-side session row                   |
| Tables         | `users`, `sessions`, `refresh_tokens`                                                                             | `admin_users`, `admin_sessions`           |

## Reader flow

```
register / login ──► { user, tokens }
                       │ accessToken (JWT, 15 min)  → memory
                       │ refreshToken (opaque)      → secure storage
API call ──► 401 unauthenticated ──► POST /auth/refresh {refreshToken}
                                      ├─ ok  → new token pair (old refresh token is now dead), retry once
                                      └─ 401 → clear storage, route to Login
logout ──► POST /auth/logout {refreshToken} ──► session revoked; clear storage
```

- **Refresh rotation with reuse detection.** Each refresh token is single use and belongs to a _family_. Presenting an already-used token revokes the whole family (the device must sign in again).
- **JWT claims:** `sub` (user id), `sid` (session id), `iat`, `exp`, `aud=amigurumi-app`, `iss`. No email or role in the token. Signing key is a Worker secret (`JWT_SIGNING_KEY`). Algorithm: EdDSA or HS256, Track B decides, documented in an ADR.
- **Concurrent refresh.** The client serialises refreshes (single in-flight promise) so two parallel 401s do not trigger a reuse alarm.
- **Never** store tokens in `localStorage`, `sessionStorage`, IndexedDB or the Pinia persisted state. On Android the refresh token (never the access token) is kept in the Android Keystore through the `SecureSession` plugin, so the session is restored when the app is reopened (see `docs/development/NATIVE-SECURE-SESSION.md`; written and unit-tested, **not yet run on a device**). Everywhere else (browser, mock adapter, or if the Keystore is unavailable) tokens stay in memory only and the reader signs in again on restart.
- **Passwords:** `min 10` characters, `max 128`; hashed with a memory-hard KDF (Argon2id or scrypt via WASM; PBKDF2-SHA256 ≥ 600 000 iterations is the floor if CPU limits force it), per-user random salt, constant-time compare. Never logged.
- **Forgot password:** always answers `200` (no account enumeration). The emailed token is single use, hashed at rest, expires in 30 minutes, and resetting revokes every session.
- **Account deletion:** `DELETE /me` removes the user and every private record (notes, highlights, progress, favourites, reminders, devices) in one transaction.
- **Suspension:** `status = suspended` makes every `/me/*` call return `403`; refresh fails.

### Rate limits (per IP + per account identifier)

| Route                   | Limit                        |
| ----------------------- | ---------------------------- |
| `/auth/login`           | 10 / 15 min, then backoff    |
| `/auth/register`        | 5 / hour                     |
| `/auth/forgot-password` | 3 / hour                     |
| `/auth/refresh`         | 60 / hour                    |
| `/admin/auth/login`     | 5 / 15 min, then lock 15 min |

## Administrator flow

```
POST /admin/auth/login {email,password} ──► Set-Cookie: __Host-amg_admin=<opaque>; HttpOnly; Secure; SameSite=Strict; Path=/
                                             body: { admin, session }
GET  /admin/auth/me ──► restores the session after a page reload (401 → show Login)
POST /admin/auth/logout ──► cookie cleared, session revoked
```

- The cookie value is an opaque random id; the session row lives in D1/KV. No JWT in the browser.
- **CSRF.** `SameSite=Strict` plus an `Origin` check against `ALLOWED_ORIGINS` on every state-changing request, plus a required `X-Amigurumi-Client: admin` header (not sendable cross-site without a CORS preflight, which the allow-list rejects).
- **CORS.** `Access-Control-Allow-Origin` echoes only allow-listed origins; `Access-Control-Allow-Credentials: true` for admin routes only. Never `*`.
- **Local development.** Admin (`localhost:4200`) and API (`localhost:8787`) are the same _site_, so `SameSite=Strict` cookies work across the two ports; browsers accept `Secure` cookies on `localhost`.
- **Roles** (`owner`, `editor`, `analyst`) are read from the session row on every request, so a role change or disable takes effect immediately.
- Admin accounts are created by an owner (`POST /admin/admins`) or by a seed script. There is no public admin registration. The first owner is seeded from `ADMIN_SEED_EMAIL` / `ADMIN_SEED_PASSWORD_HASH` (see ENVIRONMENT-VARIABLES).

## Frontend responsibilities

- A single API client (`packages/api-client`) attaches the bearer token, performs the serialised refresh-and-retry, and maps `ApiError` to typed errors. Components never touch tokens.
- Route guards only decide _which screen to show_. They are not security: the API enforces authorization on every request.
- On `403 forbidden` for a suspended account the mobile app signs out and shows the localised message.

## Mock mode

The mock adapter issues fake tokens (`mock.*`), keeps them in memory, and enforces the same status codes (`401` after logout, `404` for foreign ids) so UI error paths are exercised without a backend. Mock credentials are listed in the frontend README and never work against a real API.

## Update 2 additions

- **Email verification.** The email contains an **app deep link** (`<APP_BASE_URL>/verify-email?token=…`). The app extracts the token and calls `POST /auth/verify-email`.
  `POST /me/email-verification` re-sends it (rate limited). `User.emailVerifiedAt` is the **actual verification time**, stored when the address is verified (not derived).
  Verification is encouraged but not required to read.
- **Administrator password change.** `POST /admin/auth/change-password` (current + new, 10–128 characters, must differ). Other sessions of that administrator are revoked; the current one stays.
- **Reader avatar.** `PUT /me/avatar` (raw image ≤ 2 MB), `GET /me/avatar` (private, bearer only), `DELETE /me/avatar`. `User.avatarMediaId` is non-null while an avatar exists.
  Avatars are never served to other readers or through `getMedia`; they are removed with the account.
- **Concurrent refresh.** See API-CONTRACT.md: the loser of a race gets `409` without losing the session.
- **Password storage** now uses a server-side secret (pepper) in addition to the per-user salt (see ENVIRONMENT-VARIABLES.md).
