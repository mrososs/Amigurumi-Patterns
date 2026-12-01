# Staging release checklist (client demo)

Staging is `https://amigurumi-api-staging.amigurumi-patterns.workers.dev`. The dashboard is a separate Worker, `https://amigurumi-admin-staging.amigurumi-patterns.workers.dev`, which serves the built dashboard and forwards only `/api/v1/*` to the API, so the admin cookie stays same-origin. **Nothing here touches production.**

## 0. Before the release (integration side, done when this was written)

- [x] Draft integration PR #6 open, not merged
- [x] `pnpm check` and `pnpm build` pass; live local journeys pass; 101 of 101 operations pass in the local sweep
- [x] Dashboard bundle built in live mode into `apps/admin/dist` from a clean tree, release mode (brand logos only, no source maps, no localhost references). **Rebuild it if any dashboard code changes** (command below)
- [x] Demo APK built and signature-verified (`client-demo/Amigurumi-Client-Demo.apk`)

Rebuild the dashboard bundle:

```powershell
cd apps\admin
$env:ADMIN_RELEASE_BUILD = '1'; $env:VITE_API_MODE = 'staging'
$env:VITE_API_BASE_URL = 'https://amigurumi-admin-staging.amigurumi-patterns.workers.dev'
pnpm exec vite build --emptyOutDir
```

(`pnpm build` at the repository root produces a **development** bundle with source maps and the private photo folder. Never deploy that one.)

## 1. The release (owner, in their own terminal; Track B's tooling)

From the backend worktree, with the owner's own Wrangler login (no token is ever pasted into chat or a file):

```powershell
pnpm --filter @amigurumi/api release:staging --admin-dist D:\projects\amigurumi-wt\integration\apps\admin\dist --admin-env-file D:\projects\amigurumi-wt\integration\.env.e2e.local
```

It takes a backup and a Time Travel bookmark, rehearses migrations 0001 and 0002 on a copy, migrates, deploys the API Worker, deploys the dashboard Worker, and runs a smoke test. To redeploy only the dashboard after a rebuild: add `--admin-only`.

Rollback is Track B's: restore from the Time Travel bookmark taken at the start, redeploy the previous Worker version.

## 2. Content and accounts (Track B)

- [ ] Import run (dry run first): published patterns, drafts, photographs; counts reported
- [ ] Demo owner and demo reader created; credentials delivered privately to the owner only
- [ ] Imported photographs carry licence `pending-confirmation` (expected); the demo is for the client's own review

## 3. Verification after the release (integration side, run in this order)

| Step                              | Command or action                                                                                                                                | Pass condition                                                                                       |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------- |
| Health                            | `GET /api/v1/health` and `/ready` on both origins                                                                                                | 200                                                                                                  |
| CORS                              | preflight from `https://localhost` (the APK) and from the dashboard origin                                                                       | allowed origin echoed, admin routes refuse other origins                                             |
| Public catalogue                  | probe script `tests/e2e/scripts/probe-staging.mjs`                                                                                               | patterns, categories, featured and latest populated; every image URL loads (200, image content type) |
| Takedown caching                  | `Cache-Control` on catalogue routes                                                                                                              | `public, max-age=0, must-revalidate`                                                                 |
| Sweep                             | `E2E_TARGET=staging pnpm exec tsx scripts/live-api-sweep.ts staging.json`                                                                        | 0 unexpected (admin operations are not swept against staging)                                        |
| Reader journey, notebook workflow | `E2E_TARGET=staging pnpm exec playwright test -c playwright.live.config.ts specs/live/reader-journey.spec.ts specs/live/reader-notebook.spec.ts` | pass in AR and EN                                                                                    |
| Admin publishing journey          | same config, `specs/live/admin-publishing.spec.ts` against the dashboard origin                                                                  | pass; leaves staging as it found it                                                                  |
| Dashboard in a browser            | sign in with the demo owner (owner types it, integration never sees it)                                                                          | patterns list shows the imported content; preview equals mobile                                      |
| Matrix                            | `build-coverage-matrix.ts --local ... --staging ...`                                                                                             | staging column filled                                                                                |
| Screenshots                       | populated Arabic and English mobile, dashboard                                                                                                   | inspected, not only captured                                                                         |

## 4. Then (owner)

- [ ] Install the APK on a phone (guide in `client-demo/APK-INSTALLATION-GUIDE-AR.md`) and run the two device checklists
- [ ] Disable or rotate the temporary test owner on staging (see `REMAINING-BLOCKERS.md` item 4)

## Safety rules that apply throughout

No production deploy. No secrets, keystores, imported content or client photographs in git. No force push. PR #6 and PRs #1 to #5 are not merged by this process. Integration does not read the demo credentials and does not change staging data except through the tests listed above, which create and remove their own rows.
