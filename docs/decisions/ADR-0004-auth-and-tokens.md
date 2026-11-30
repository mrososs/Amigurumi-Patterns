# ADR-0004: Authentication and token storage

Status: accepted · 2026-11-30 (algorithm choice delegated to Track B)

## Decision

- **Readers (mobile):** 15-minute access JWT in the `Authorization` header + single-use rotating refresh token with reuse detection. Refresh token lives in native secure storage (Keystore). The access token is memory-only. Nothing in `localStorage`/IndexedDB/persisted Pinia.
- **Administrators (web):** opaque session id in an `HttpOnly; Secure; SameSite=Strict` `__Host-` cookie; CSRF defended by `SameSite`, an `Origin` allow-list and a required custom header. No JWT in the browser.
- Two identity tables (`users`, `admin_users`); tokens for one are rejected by the other's routes.
- Until the native secure-storage plugin exists, the mobile app keeps tokens in memory and signs in again on restart. This is stated in the UI of the prototype, not hidden.

## Rejected

- JWT in `localStorage` for admin: readable by any XSS, which a rich-text editor makes more plausible.
- Long-lived access tokens: no revocation.
- One shared identity table with a role column: a reader bug could become an admin bug.

See `docs/integration/AUTH-FLOW.md`.
