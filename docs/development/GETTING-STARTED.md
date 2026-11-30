# Getting started

## Requirements

- Node.js ≥ 22.13 (CI and `.nvmrc` use 24)
- pnpm 10 (`npm i -g pnpm@10`); the exact version is pinned in `package.json`
- Git

## Install and verify

```powershell
pnpm install
pnpm check          # format, lint, typecheck, tests, openapi freshness
```

## Commands

| Command                        | What it does                                                        |
| ------------------------------ | ------------------------------------------------------------------- |
| `pnpm check`                   | everything CI runs                                                  |
| `pnpm test` / `pnpm typecheck` | via Turborepo, cached                                               |
| `pnpm lint` / `pnpm format`    | ESLint (type-aware, strict) / Prettier                              |
| `pnpm contracts:generate`      | regenerate `docs/integration/openapi.yaml` after changing contracts |
| `pnpm contracts:check`         | fail if `openapi.yaml` is stale                                     |
| `pnpm dev:mobile`              | mobile app on <http://localhost:8100> (frontend branch)             |
| `pnpm dev:admin`               | dashboard on <http://localhost:4200> (frontend branch)              |
| `pnpm dev:api`                 | Worker on <http://localhost:8787> (backend branch)                  |
| `pnpm dev:design`              | design-system showcase on <http://localhost:6006> (frontend branch) |

The mobile, admin and design scripts run on the frontend branch; `dev:api` prints a notice until the backend branch implements it.

End-to-end and visual tests: `pnpm --filter @amigurumi/e2e test:e2e` (uses the installed Edge or Chrome; set `E2E_CHANNEL=chromium` after `pnpm exec playwright install chromium`). Screenshots go to `tests/e2e/screenshots/` (git-ignored: they contain client photographs).

## Conventions

- TypeScript strict, no `any`, no non-null assertions in app code, imports with explicit `.ts` extensions inside packages.
- Validate at boundaries with Zod; derive types with `z.infer`.
- Feature-based folders inside apps. Mock data lives in fixtures, never in views.
- Tests live next to the code (`*.test.ts`); Playwright in `tests/e2e`.
- No secrets in the repo. Copy `.env.example`; real values go in untracked files.
