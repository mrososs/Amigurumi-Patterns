# tests/e2e

Playwright end-to-end and visual tests. **Owner: Track A.** Added on the frontend branch as the `@amigurumi/e2e` package.

Runs against the mock API (`VITE_API_MODE=mock`). Viewports: 360×800, 390×844, 412×915, 430×932 (mobile) and 1280, 1440 (dashboard), each in Arabic and English.

## Run

```powershell
pnpm --filter @amigurumi/e2e test:e2e                 # all projects (about 3 minutes)
pnpm --filter @amigurumi/e2e exec playwright test --project=mobile-390x844-ar
pnpm --filter @amigurumi/e2e report              # HTML report
```

The dev servers are started (or reused) automatically in mock mode. Each screen is checked for direction (`html[dir]`), no horizontal overflow, and saved as a screenshot for inspection.
