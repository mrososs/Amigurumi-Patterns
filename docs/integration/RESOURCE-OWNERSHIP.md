# Resource ownership

Two Claude sessions work in parallel in separate Git worktrees. **Each path has exactly one owner.** A session edits only paths it owns.
Shared paths change only through a PR into `develop` (see the contract change protocol).

## Path ownership

| Path                                                                                                                                                                                               | Owner                                    | Notes                                                                                    |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------------------------------- |
| `apps/mobile/**`                                                                                                                                                                                   | **Track A** (`feat/frontend-foundation`) |                                                                                          |
| `apps/admin/**`                                                                                                                                                                                    | **Track A**                              |                                                                                          |
| `packages/design-tokens/**`, `packages/ui/**`, `packages/article-renderer/**`, `packages/localization/**`, `packages/api-client/**`                                                                | **Track A**                              | created on the frontend branch                                                           |
| `packages/article-schema/**`                                                                                                                                                                       | **Track A**                              | format changes are _shared_ (contract change protocol)                                   |
| `tests/e2e/**`                                                                                                                                                                                     | **Track A**                              | Playwright runs against mock mode                                                        |
| `docs/design/**`                                                                                                                                                                                   | **Track A**                              |                                                                                          |
| `apps/api/**`                                                                                                                                                                                      | **Track B** (`feat/cloudflare-backend`)  | Worker, D1 migrations, seed scripts                                                      |
| `infrastructure/cloudflare/**`                                                                                                                                                                     | **Track B**                              | wrangler config, bindings docs. Resources are created only by an explicit, approved task |
| `.github/workflows/deploy-*.yml`                                                                                                                                                                   | **Track B**                              | none exist yet                                                                           |
| `packages/contracts/**`                                                                                                                                                                            | **Shared**                               | contract change protocol                                                                 |
| `docs/integration/**`                                                                                                                                                                              | **Shared**                               | same protocol; `openapi.yaml` is generated                                               |
| `docs/architecture/**`, `docs/decisions/**`                                                                                                                                                        | **Shared**                               | add new ADRs; do not rewrite someone else's                                              |
| Root config: `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`, `turbo.json`, `tsconfig.base.json`, `eslint.config.js`, `.github/workflows/ci.yml`, `AGENTS.md`, `CLAUDE.md`, `.env.example` | **Shared, baseline-locked**              | change on `develop` via a small PR (`chore:`); feature branches do not edit them         |

### Lockfile

`pnpm-lock.yaml` conflicts are mechanical. Rule: never hand-merge it. After merging `develop`, run `pnpm install` and commit the result.
Add dependencies only to the package that owns them (`pnpm --filter <pkg> add ...`), which keeps lockfile churn local.

## Data and resource ownership (runtime)

| Resource                                                                | Owner               | Who may read                                                                 | Who may write                          |
| ----------------------------------------------------------------------- | ------------------- | ---------------------------------------------------------------------------- | -------------------------------------- |
| Reader account (`users`)                                                | the reader          | the reader; admins see `ManagedUser` only                                    | the reader (profile); owners (suspend) |
| **Notes, highlights, reading progress, favourites, reminders, devices** | **the reader**      | **only the reader.** No admin route, no analytics export, no support tooling | the reader                             |
| Reading preferences                                                     | the reader          | the reader                                                                   | the reader                             |
| Patterns, articles, categories, tags                                    | the publishing team | public when `published`; admins always                                       | `editor`, `owner`                      |
| Media assets                                                            | the publishing team | public variants of assets referenced by published content; admins all        | `editor`, `owner`                      |
| Broadcasts                                                              | the publishing team | admins                                                                       | `editor`, `owner`                      |
| Analytics                                                               | the product         | `analyst`, `owner` (aggregates only)                                         | the ingest endpoint (anonymous)        |
| Ad placements                                                           | the business        | public config of enabled ones; admins all                                    | `owner`                                |
| Admin accounts, roles                                                   | owners              | `owner`                                                                      | `owner`                                |
| Secrets, signing keys                                                   | Cloudflare secrets  | the Worker runtime only                                                      | whoever runs `wrangler secret put`     |

## Operational ownership

- **Cloudflare account, D1, R2, KV, secrets:** the project owner creates and funds them. Neither session creates real Cloudflare
  resources unless the owner explicitly asks. Local development uses `wrangler dev` with local bindings.
- **GitHub:** `main` is stable and updated only by merging `develop`; `develop` receives reviewed PRs from feature branches. No force-pushes.
  Frontend and backend work reaches `develop` through draft-then-ready pull requests.
- **Assets and licences:** the client owns the photographs. Status is tracked in `docs/design/ASSETS.md`.
