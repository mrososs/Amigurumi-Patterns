# Contract compatibility

Scope: contract updates 1 (PR #3) and 2 (PR #4) on top of the baseline, as integrated on `feat/integration`.
Evidence is a test or a live run; where something is only reasoned, it says so.

## What changed on the wire

### Update 1 (PR #3): optional response fields, one tightening

| Change                                           | Kind                            | Old client reading a new server                      | New client reading an old server |
| ------------------------------------------------ | ------------------------------- | ---------------------------------------------------- | -------------------------------- |
| `MediaRef.licenseStatus`                         | optional response field         | **rejects the payload** when strict validation is on | accepts (absent)                 |
| `Category.cover`                                 | optional response field         | **rejects** when strict validation is on             | accepts (absent)                 |
| `PatternDetail.favorited`                        | optional response field         | **rejects** when strict validation is on             | accepts (absent)                 |
| designer and credit URLs are `http`/`https` only | tightening of an existing field | rows with other schemes fail validation on write     | n/a                              |
| `ListResult` generic, list types exported        | typing only                     | none                                                 | none                             |

All response schemas are `strictObject`, so an **unknown field is an error**, not ignored. That is deliberate (it catches drift) and is why rollout order matters.

### Update 2 (PR #4): 12 operations (92 total)

`verifyEmail`, `resendVerification`, `uploadMyAvatar`, `getMyAvatar`, `deleteMyAvatar`, `getMedia`, `adminUploadMediaContent`,
`adminChangePassword`, `adminArchivePattern`, `adminGetSettings`, `adminUpdateSettings`, `adminSetFeaturedPatterns`.
Additive. One tightening: `UpdateProfileRequest.avatarMediaId` is now `null`-only (avatars arrive through `uploadMyAvatar`).
Also: `refresh` documents `409` (a concurrent loser; the session is not revoked), and `GET /admin/media?unused=true`.
Four of the operations carry raw bytes (`RawOperationId`); they are not JSON and are mounted by hand in the Worker.

## Required rollout order

1. **Merge the contracts** (PR #3, then PR #4).
2. **Ship clients and the mock** that accept the new fields. Done on `feat/integration`: the contract schemas mark the fields optional, so one client build handles both old and new servers.
3. **Then deploy the server** that emits them.

Reverse order breaks any **strictly validating** old client. In practice:

- **Production builds do not parse responses.** `validateResponses` is on only in development and in tests (`import.meta.env.DEV`), so an old production app would not reject the new fields even though its schemas would. This is reasoning about the code, not a tested production scenario.
- **Development builds, Playwright and the live sweep do parse** and would fail on an unknown field.
- **Staging today runs the older Worker.** It sends none of the new fields and has none of the 12 new operations; the integrated frontend works against it for everything in update 0 (see E2E-TEST-REPORT.md for what was run).

## How the frontend handles absence (explicit rules)

| Field                             | Rule                                                                                                                                                                                                 | Where                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| `licenseStatus` absent            | treated as **unknown**, never as `confirmed`. Publishing needs an explicit acknowledgement; `blocked` is always an error                                                                             | admin editor publish checklist, media badges, patterns table |
| `favorited` absent                | **never overwrites** a known favourite state; a stale `false` is ignored if it predates the reader's latest toggle. Full favourites list is paged (not just the first 100) to answer "is this saved" | `apps/mobile/src/shared/favorites`                           |
| `Category.cover` absent or `null` | use a cover from a pattern in the home feed, else the labelled placeholder; never crash                                                                                                              | mobile category tiles                                        |
| non-http(s) designer/credit URL   | not rendered as a link                                                                                                                                                                               | reader, defence in depth                                     |

The client also attaches the reader's token to `getPattern` (the only public route whose answer depends on the reader) so the server can fill
`favorited`; if the server rejects that token the call is repeated as a guest, so a stale token never breaks a public page.

## Evidence

| Claim                                                    | Evidence                                                                                                      |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| New clients accept old-server payloads (fields absent)   | `packages/contracts/src/compat-update-1.test.ts`, `contract-update-1.test.ts` (unit, schema level)            |
| Old strict clients reject new payloads, so order matters | `compat-update-1.test.ts` ("NEW servers vs OLD strict clients")                                               |
| The mock can emit the legacy shape                       | `createMockTransport({ legacyShapes: true })`, `packages/api-client/src/mock/behaviour-update2-admin.test.ts` |
| Absent optional fields are handled in the UI             | mobile `Category.cover` tests, `useFavorites` tests (absent vs false), admin licence-unknown tests            |
| Real server answers validate against the strict schemas  | live sweep, see API-COVERAGE-MATRIX.md and E2E-TEST-REPORT.md                                                 |
| Every operation exists in the Worker                     | `apps/api` route table is built from `routes.ts`; 254 backend tests pass                                      |

## Open compatibility items

- **No tested production scenario** for an old production app against a new server (see above). Validate on a staging deploy before a real release.
- **Staging is behind.** It will not emit the new fields or serve the new operations until Track B's code is deployed by the owner.
- **`adminListMedia` has no lookup by id.** The editor's licence check pages the list (at most five pages of 100). A pattern using an older asset beyond that shows "unknown". A small contract addition (`ids` filter or `adminGetMedia`) would make it exact. Not approved yet.
- **`verifyEmail` error detail.** Track B now answers `400 validation_failed` with `details[0] = { path: "token", message: "expired" | "invalid" }`; the mobile page currently shows one combined message and can be split once it is confirmed against a deployed Worker.
