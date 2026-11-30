# ADR-0005: Mock-first frontend with switchable API modes

Status: accepted · 2026-11-30

## Decision

- The frontends depend on a typed `ApiClient` built from the route table. Three interchangeable transports: **mock** (in-browser adapter, default), **local** (`wrangler dev`), **staging**.
- Mode comes from `VITE_API_MODE` and `VITE_API_BASE_URL`, parsed once with `parseClientEnv()`. No component reads `import.meta.env` or contains a URL.
- The mock adapter implements every operation, returns contract-valid fixtures (parsed against the response schema in tests), and reproduces documented errors (401, 403, 404, 409 revision conflict, 422).
- Fixtures live in `packages/api-client/src/mock/fixtures`, never inside views. Sample analytics and ads carry `isSampleData: true` and the UI labels them.
- TanStack Vue Query owns caching and loading/error states.

## Consequences

Frontend work never blocks on the backend. Integration (`feat/integration`) is a configuration change plus fixing contract drift found by running the same Playwright suite against `local`.
