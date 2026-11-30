# Cost estimate

Figures are Cloudflare's published limits and prices as read on 2026-11-30 (developers.cloudflare.com/workers/platform/limits, /workers/platform/pricing, /d1/platform/pricing, /r2/pricing). **Verify before committing money.** No billable resource was created and no payment method or plan was changed.

## Summary

| Service                     | Free allowance                                                                           | Likely early cost                                                | Needs approval to start charging?            |
| --------------------------- | ---------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------- |
| Workers (API)               | 100 000 requests/day, **10 ms CPU per request**, 50 subrequests, 5 cron triggers/account | $0 in staging, **but see the CPU warning**                       | Upgrading to Workers Paid ($5/month minimum) |
| D1                          | 5 M rows read/day, **100 000 rows written/day**, 5 GB, 10 databases                      | $0 at launch scale                                               | Only on Workers Paid overage                 |
| R2                          | 10 GB-month, 1 M Class A, 10 M Class B ops/month, free egress                            | $0 at launch scale, but **activation may need a payment method** | Yes: enabling R2                             |
| Cron triggers               | 5 per account; this project uses 1                                                       | $0                                                               | No                                           |
| Email (verification, reset) | none included                                                                            | provider-dependent; most have a small free tier                  | Yes: pick a provider                         |
| Push (FCM)                  | Firebase Cloud Messaging is free                                                         | $0                                                               | Needs Firebase project + credentials         |
| AdMob                       | revenue-share, no fee                                                                    | $0 to integrate                                                  | Needs AdMob account                          |
| Analytics                   | stored in D1 (aggregates)                                                                | included in D1 limits                                            | No                                           |

## The one real risk: Workers Free CPU limit (10 ms)

The API does JSON validation (Zod), SQL (Drizzle), Better Auth initialisation and PBKDF2 hashing per request. Cloudflare caps CPU at **10 ms per request on Workers Free** and returns error 1102 beyond it.

- Cheap requests (catalogue reads, health, progress writes) should fit.
- **Register, login, password reset and admin login hash a password (PBKDF2, 100 000 iterations, the Workers maximum) and may exceed 10 ms.** In local workerd these complete in tens of milliseconds, but local runs do not enforce the limit.
- This is only knowable by testing in staging. If staging logs show 1102 on auth routes, the options are (a) Workers Paid at **$5/month** (CPU limit up to 5 minutes), or (b) lowering PBKDF2 iterations, which weakens password storage and is not recommended.
- The plan recorded for the account was not readable by the connector; if it is already Workers Paid the risk disappears.

**Observed on staging (2026-11-30):** register, login and admin login all succeeded (≈ 580-700 ms round trip) with **no 1102**, across 47 smoke checks. That does not prove the limit is safe under load or for heavier operations, and the plan could not be read; monitor 1102 in `wrangler tail` and the dashboard.

**Decision needed from the owner only if staging shows 1102.** Nothing was upgraded.

## Usage model (per month, illustrative)

Assumptions: 2 000 readers, 20 sessions each, 6 API calls per session, 1 write per 3 reads.

| Quantity           | Estimate                                                                                                                          | Free limit      | Verdict                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------- | --------------- | ---------------------------------------------------------------------------- |
| API requests       | 2 000 × 20 × 6 = 240 000 / month ≈ 8 000 / day                                                                                    | 100 000 / day   | far below                                                                    |
| D1 rows read       | ≈ 5 per request → 40 000 / day                                                                                                    | 5 000 000 / day | far below                                                                    |
| D1 rows written    | ≈ 2 per write request (+ index rows) → ≈ 8 000 / day, plus one fan-out write per reader per published pattern (2 000 per publish) | 100 000 / day   | below; publishing 10 patterns in a day with 2 000 readers is ≈ 20 000 writes |
| R2 storage         | 300 patterns × 8 images × 300 KB ≈ 0.7 GB                                                                                         | 10 GB-month     | within free                                                                  |
| R2 reads (Class B) | each image view ≈ 1 read, cached 5 min at the edge                                                                                | 10 M / month    | within free                                                                  |

Safeguards already built in (reduce usage): public catalogue responses cache for 60 s with stale-while-revalidate; rate limiting only on sensitive routes; analytics events are deduplicated and aggregated, raw events kept 90 days then deleted; notification fan-out is one `INSERT … SELECT` capped at 5 000 recipients; indexed queries (see DATABASE-SCHEMA.md); scheduled job runs every 5 minutes and does indexed lookups only.

Watch: `rows_written` per day (D1 dashboard → Metrics), request count per day, and 1102 errors.

## What would start costing money, and what each costs

| Trigger                                  | Cost                                                                             |
| ---------------------------------------- | -------------------------------------------------------------------------------- |
| Workers Paid                             | $5/month minimum; then 10 M requests + 30 M CPU-ms included, overage per million |
| D1 beyond free (only meaningful on Paid) | rows read $0.001/M, rows written $1.00/M, storage $0.75/GB-month                 |
| More than 10 databases (Free)            | not needed: 1 staging + 1 production                                             |
| R2 beyond free                           | $0.015/GB-month, Class A $4.50/M, Class B $0.36/M, egress free                   |
| Transactional email                      | provider-specific                                                                |
| Custom domain                            | domain registration/DNS (not configured)                                         |

## Production

Provision production only after the owner approves: Workers Paid is recommended for production because of the CPU limit and the 100 000 requests/day cap, so budget **≈ $5/month** baseline plus usage.
