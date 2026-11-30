# @amigurumi/api

Cloudflare Workers API. **Owner: Track B** (`feat/cloudflare-backend`). Dev port **8787**.

Not implemented in the baseline. It must implement every operation in `packages/contracts/src/routes.ts` exactly as `docs/integration/openapi.yaml` describes,
following `docs/integration/AUTH-FLOW.md` and `DATA-MODEL.md`. D1 migrations live in `apps/api/migrations/`. Local secrets: copy `.dev.vars.example` to `.dev.vars`.

Do not create real Cloudflare resources without explicit approval from the project owner.
