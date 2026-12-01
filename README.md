# Amigurumi Platform

An editorial crochet-pattern platform for Arabic and English readers: a **mobile reader app**, an **admin dashboard** with a rich-text
editor and live mobile preview, and a **Cloudflare API**. Patterns are complete, continuously scrollable articles. This is not a stitch counter.

- Design (source of truth): <https://claude.ai/artifact/Hn6MpB4GW2gpJhcdwRtRCD>, summarised in [`docs/design/DESIGN-REFERENCE.md`](docs/design/DESIGN-REFERENCE.md)
- Repository: <https://github.com/mrososs/Amigurumi-Patterns>

## Status

Architecture baseline on `develop`: monorepo tooling, shared contracts and the article schema.
Two tracks build on it in parallel:

| Track | Branch                     | Scope                                                |
| ----- | -------------------------- | ---------------------------------------------------- |
| A     | `feat/frontend-foundation` | design system, mobile app, admin dashboard, mock API |
| B     | `feat/cloudflare-backend`  | Cloudflare Worker, D1, R2, auth, API                 |

## Layout

```
apps/        mobile (A) · admin (A) · api (B)
packages/    contracts · article-schema   (+ design-tokens, ui, article-renderer, localization, api-client on the frontend branch)
docs/        architecture · design · integration · development · decisions
infrastructure/cloudflare   (B)
tests/e2e                   (A)
```

## Quick start

```powershell
pnpm install
pnpm check      # format, lint, typecheck, tests, openapi freshness
```

Ports: mobile 8100 · admin 4200 · api 8787 · design system 6006. Details: [`docs/development/GETTING-STARTED.md`](docs/development/GETTING-STARTED.md).

## Read first

1. [`docs/architecture/OVERVIEW.md`](docs/architecture/OVERVIEW.md)
2. [`docs/integration/`](docs/integration): API contract, data model, auth flow, article schema, environment variables, boundaries, resource ownership, generated `openapi.yaml`
3. [`docs/decisions/`](docs/decisions): ADRs
4. [`docs/development/GIT-WORKFLOW.md`](docs/development/GIT-WORKFLOW.md): branches and worktrees

## Assets

Client photographs are **not** in this public repository; see [`docs/design/ASSETS.md`](docs/design/ASSETS.md) and ADR-0006.

## Frontend track (`feat/frontend-foundation`)

Mobile app, admin dashboard, article editor, design-system showcase and a mock API are implemented and run without a backend:

```powershell
pnpm dev:mobile   # http://localhost:8100
pnpm dev:admin    # http://localhost:4200
pnpm dev:design   # http://localhost:6006
```

What is working, what is simulated and what is untested: [`docs/development/FRONTEND-PROGRESS.md`](docs/development/FRONTEND-PROGRESS.md).
Contract changes proposed to the backend session: [`docs/integration/CONTRACT-PROPOSALS.md`](docs/integration/CONTRACT-PROPOSALS.md).
