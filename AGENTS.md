# AGENTS.md

Instructions for any AI coding agent working in this repository. (`CLAUDE.md` points here and adds Claude-specific notes.)

## Product in one paragraph

Editorial crochet **pattern articles** (Arabic RTL and English LTR), read on a phone, written in a dashboard. A pattern is one continuously
scrollable article. **Never** add stitch counters, round cards, step-by-step "next" flows or project management.

## Where to look

- Design truth: `docs/design/DESIGN-REFERENCE.md` (+ the design canvas URL inside). Do not redesign or invent a visual identity.
- Contracts: `packages/contracts` (Zod, route table) → generated `docs/integration/openapi.yaml`. Article format: `packages/article-schema`.
- Ownership, branches, worktrees: `docs/integration/RESOURCE-OWNERSHIP.md`, `docs/development/GIT-WORKFLOW.md`.
- Decisions: `docs/decisions/`.

## Parallel sessions: hard rules

1. Know your track and edit **only the paths you own** (RESOURCE-OWNERSHIP.md). Track A = frontends and UI packages; Track B = `apps/api`, `infrastructure/cloudflare`.
2. Work in your own **git worktree** on your own branch. Never edit another session's worktree.
3. **Contracts are shared.** Change `packages/contracts`, `packages/article-schema` or `docs/integration/*` only through a `contract:` PR into `develop`, and record it in `docs/integration/CONTRACT-CHANGELOG.md`.
4. Root config (`package.json`, `pnpm-workspace.yaml`, lockfile, `turbo.json`, tsconfig, ESLint, CI, `.env.example`) is baseline-locked: small `chore:` PRs into `develop` only. Never hand-merge `pnpm-lock.yaml`; run `pnpm install`.
5. Do not force-push, rewrite shared history, merge feature branches, or push to `main`. Open **draft PRs** into `develop` for milestones.
6. Do not create real Cloudflare resources or deploy anything unless the project owner explicitly asks. No production deploys.
7. Do not modify unrelated repositories (including the owner's other projects).

## Engineering rules

- TypeScript `strict`; **no `any`**; no non-null assertions in app code; validate external data with Zod; derive types with `z.infer`.
- Do not duplicate business logic across apps: put it in a shared package. Do not hard-code mock data in views (fixtures only). Do not hard-code API URLs (parsed env only).
- Components stay small and focused. Feature-based folders. Ionic components only in `apps/mobile`; dashboard components only in `apps/admin`.
- **Security:** never commit secrets (`.env*`, `.dev.vars`, keys, tokens). Never store tokens in `localStorage`/IndexedDB. Never render article content with `v-html`; use the shared renderer. Sanitise by schema validation.
- **Privacy:** reader notes, highlights, progress, favourites and reminders are private to the reader. Never add an admin route, export or analytics event that exposes them.
- **Honesty:** label simulated behaviour (mock data, simulated TTS, sample analytics/ads). Do not claim a native feature works until tested on Android. No fake browser screenshot protection.
- **Assets:** use only files tracked in `docs/design/ASSETS.md`; never commit anything from `assets-private/`; never ship `blocked` or unconfirmed assets in a release.
- Run `pnpm check` before every commit. Write tests for article rendering, annotations, localisation, reading settings and navigation.

## Commands

`pnpm install` · `pnpm check` · `pnpm test` · `pnpm lint` · `pnpm format` · `pnpm contracts:generate` · `pnpm contracts:check`
Ports: mobile 8100, admin 4200, api 8787, design system 6006.
