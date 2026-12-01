# ADR-0004: Authentication and token storage

Status: accepted · 2026-11-30 (algorithm choice delegated to Track B)

## Decision

- **Readers (mobile):** 15-minute access JWT in the `Authorization` header + single-use rotating refresh token with reuse detection. Refresh token lives in native secure storage (Keystore). The access token is memory-only. Nothing in `localStorage`/IndexedDB/persisted Pinia.
- **Administrators (web):** opaque session id in an `HttpOnly; Secure; SameSite=Strict` `__Host-` cookie; CSRF defended by `SameSite`, an `Origin` allow-list and a required custom header. No JWT in the browser.
- Two identity tables (`users`, `admin_users`); tokens for one are rejected by the other's routes.
- The Android `SecureSession` plugin (Keystore AES-256-GCM) now stores the refresh token and the app restores the session at start-up. It has not been run on a device yet. When the plugin or the Keystore is unavailable the app keeps tokens in memory and signs in again on restart, and Settings says so.

## Rejected

- JWT in `localStorage` for admin: readable by any XSS, which a rich-text editor makes more plausible.
- Long-lived access tokens: no revocation.
- One shared identity table with a role column: a reader bug could become an admin bug.

See `docs/integration/AUTH-FLOW.md`.
