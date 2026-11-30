# ADR-0001: Monorepo shape

Status: accepted · 2026-11-30

## Context

Two parallel sessions build one product. The proposed layout listed twelve packages. Several would contain a handful of lines.

## Decision

- **pnpm workspaces + Turborepo.** Turborepo earns its place: three apps and several packages with `typecheck`/`test`/`build` dependency order and caching, and CI time matters on a project with two parallel tracks. It adds one dev dependency and one small config file.
- **Create packages only when there are two consumers or a real boundary.** Baseline: `contracts`, `article-schema`. Added on the frontend branch when first needed: `design-tokens`, `ui`, `article-renderer`, `localization`, `api-client`.
- **Dropped from the proposal:** `config` (root `tsconfig.base.json` and `eslint.config.js` are enough), `utils` (a dumping ground; put helpers beside their use), `validation` (that _is_ `contracts`), `database` (D1 migrations belong to the API that runs them: `apps/api/migrations`).
- **Internal packages are consumed as TypeScript source** (`"exports": "./src/index.ts"`): no build step, instant HMR, one type-check. Vite, Vitest and Wrangler all bundle TS. If a package is ever published, add a build then.
- **Root files are baseline-locked** (see RESOURCE-OWNERSHIP) so parallel branches do not collide on lockfile, tsconfig or CI.

## Consequences

Fewer moving parts; faster installs. If `ui` and `design-tokens` stay tiny they can merge. Revisit when the frontend branch reports.
