# Architecture overview

An **editorial crochet pattern platform**: readers scroll complete articles on their phones; a small team writes them in a dashboard.
It is deliberately _not_ a stitch-counter or project manager: no rounds, no counters, no mandatory "next" steps.

## System

```
┌────────────────────┐     ┌────────────────────┐
│  apps/mobile       │     │  apps/admin        │
│  Ionic Vue +       │     │  Vue 3 dashboard   │
│  Capacitor (RTL/LTR)│     │  Tiptap editor     │
└─────────┬──────────┘     └─────────┬──────────┘
          │  shared packages:  design-tokens · ui* · article-renderer* · localization* · api-client*
          │                    article-schema · contracts   (* = created on the frontend branch)
          ▼                           ▼
        ┌───────────────  @amigurumi/api-client  ───────────────┐
        │  mock adapter │ local API │ Cloudflare staging API    │  VITE_API_MODE
        └───────────────────────────┬───────────────────────────┘
                                    ▼
                      apps/api  (Cloudflare Worker, Track B)
                      D1 · R2 · KV · secrets
```

## Repository layout

```
apps/
  mobile/   Track A   reader app (Ionic Vue, Capacitor)
  admin/    Track A   dashboard (Vue 3, Tiptap)
  api/      Track B   Worker: routes, D1 migrations, seed, tests
packages/
  contracts/        Zod schemas, types, route table → openapi.yaml; env schema      (shared)
  article-schema/   article document, strict validation, anchors, text utilities    (A; changes shared)
  design-tokens/    colour, type, spacing, radii, elevation, themes                 (A, Phase 1)
  ui/               presentational Vue components + assets, no Ionic                (A, Phase 1)
  article-renderer/ ArticleDocument → Vue vnodes, used by reader and preview        (A, Phase 1)
  localization/     ar/en messages, locale + numeral helpers                        (A, Phase 1)
  api-client/       typed client, auth/refresh, error mapping, mock adapter         (A, Phase 1)
infrastructure/cloudflare/   Track B   wrangler config and notes
docs/{architecture,design,integration,development,decisions}
tests/e2e/                   Playwright (A)
```

Changes from the originally proposed layout, with reasons in [ADR-0001](../decisions/ADR-0001-monorepo-shape.md):
no `config`, `utils`, `validation` or `database` packages. They would hold trivial code. Shared tsconfig/ESLint live at the root;
validation is part of `contracts`; the D1 schema belongs to the API; helpers live in the package that uses them.

## Principles

1. **Contracts first.** One Zod source feeds types, runtime validation, OpenAPI, the mock adapter and the Worker.
2. **One article, one renderer.** Reader and dashboard preview render the same validated document with the same code and tokens.
3. **Privacy by construction.** Reader-private data has no admin route; analytics carry no free text.
4. **Honest prototype.** Simulated behaviour is labelled; native features are interfaces until tested on Android.
5. **Feature-based apps.** Inside each app, code is grouped by feature (`features/reader`, `features/library`, …), not by file type.
6. **Small, strict, boring.** Strict TypeScript, no `any`, no duplicated business logic, no component over ~250 lines.

## Frontend structure (target)

```
apps/mobile/src/
  app/            bootstrap, router, providers, env, i18n setup
  features/       home · explore · search · reader · library · notes · reminders · notifications · profile · settings · auth · onboarding
    <feature>/    pages/ components/ composables/ stores/ api.ts
  native/         interfaces + web fallbacks: tts, contentProtection, push, ads, storage, lifecycle, secureSession
  shared/         layout shell, tab bar, sheets (Ionic-specific, mobile only)
apps/admin/src/
  app/ · features/ (patterns, editor, preview, categories, media, users, notifications, analytics, advertising, settings, auth) · shared/
```

Ionic components stay inside `apps/mobile`; dashboard components stay inside `apps/admin`. `packages/ui` holds framework-light,
presentational pieces both can use (cards, chips, badges, icons wrappers) built only on design tokens.

## Native boundaries

`apps/mobile/src/native/*` defines TypeScript interfaces and web fallbacks for: Android screenshot protection (`FLAG_SECURE`),
text-to-speech, push notifications, AdMob, native storage, app lifecycle and secure session persistence. The fallbacks are
explicit simulations and the UI says so. Real Capacitor plugins arrive in dedicated tasks, tested on a device. No browser-based "screenshot protection" is implemented.

## Environments

| Env     | API                                 | Used for                            |
| ------- | ----------------------------------- | ----------------------------------- |
| mock    | in-browser adapter                  | default development, Playwright, CI |
| local   | `wrangler dev` on :8787             | integration work                    |
| staging | Cloudflare Worker (Track B deploys) | acceptance testing                  |

Ports: mobile 8100 · admin 4200 · api 8787 · design system showcase 6006.
