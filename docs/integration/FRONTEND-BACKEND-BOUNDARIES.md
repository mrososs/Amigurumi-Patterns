# Frontend ↔ backend boundaries

## Who owns what

| Concern                       | Frontend (Track A)                                                              | Backend (Track B)                                      |
| ----------------------------- | ------------------------------------------------------------------------------- | ------------------------------------------------------ |
| Request/response shapes       | consume `@amigurumi/contracts`                                                  | implement them; change only through the protocol below |
| Validation                    | client-side UX validation with the **same Zod schemas**                         | authoritative validation of every input                |
| Authorization                 | hides what a user cannot do (route guards, disabled buttons)                    | **enforces** it on every request                       |
| Article content               | edits (Tiptap), renders (shared renderer), validates on read                    | validates and stores JSON; never renders HTML          |
| Annotations                   | creates anchors, resolves them against the current article, shows orphaned ones | stores them per user; does not interpret anchors       |
| Reading position, preferences | applies locally first, syncs in the background                                  | stores per user                                        |
| Localisation                  | all UI strings and error text, from `error.code`                                | English `message` for developers only                  |
| Caching                       | TanStack Query (stale-while-revalidate, per-resource keys)                      | HTTP cache headers and ETags on the public catalogue   |
| Media                         | requests upload targets, uploads straight to R2, shows variants                 | issues one-time targets, verifies and derives variants |
| Analytics                     | sends anonymous, structured events in batches                                   | validates, stores, aggregates                          |
| Licence gating                | shows each asset's licence badge                                                | refuses to publish unconfirmed assets in production    |
| Tokens                        | keeps refresh token in secure storage, access token in memory                   | issues, rotates, revokes                               |

## Rules of the road

1. **No logic duplication.** Anything both sides need to decide the same way lives in a shared package
   (`contracts`, `article-schema`), not in two implementations.
2. **The API is the only place with secrets.** Frontends contain no keys. `VITE_*` values are public.
3. **The client never trusts itself.** It may _predict_ (optimistic UI) but always reconciles with the server response.
4. **The server never trusts the client.** Ownership comes from the token, never from a body field (`userId` is not in any request schema).
5. **Offline-tolerant writes.** Annotations, progress and preferences are written locally first and synced with idempotent `PUT`s
   using client-generated ids. Conflicts: last write wins by `updatedAt` except notes, where the longer-edited version is kept and the other is saved as a second note rather than discarded.
6. **Prototype vs. working.** The UI must label simulated behaviour (mock data, simulated TTS, sample analytics/ads) so no one mistakes it for production. Contract fields `isSampleData` exist for this.

## Mock adapter parity

The frontend ships a mock adapter (`packages/api-client/src/mock`) that implements **every operation in `routes.ts`**, returns
contract-valid data, and reproduces the documented error codes. A test asserts that each operation id has a mock handler and that
every mock response parses with its response schema. When the real API exists, switching `VITE_API_MODE` must require no UI change.

## Contract change protocol

Contracts are the one thing both tracks edit. To keep that safe:

1. **Propose.** Open a PR into `develop` that touches only `packages/contracts`, `packages/article-schema` (if the article format changes),
   `docs/integration/*` and the regenerated `openapi.yaml`. Title it `contract: <summary>`; label it `contract-change`.
2. **Classify.** _Additive_ (new optional field, new endpoint) can merge after the other track acknowledges. _Breaking_ (rename, remove,
   tighten, change semantics) needs both tracks to agree and a migration note in the PR.
3. **Regenerate.** `pnpm contracts:generate`; CI fails if `openapi.yaml` is stale or if any test fails.
4. **Update adapters in the same PR or immediately after:** mock adapter (Track A) and Worker handlers (Track B). The proposing track updates its own side in the PR.
5. **Sync.** The other track merges `develop` into its feature branch before continuing. Neither feature branch edits contract files directly outside a `contract:` PR.
6. **Record.** Add a line to [`CONTRACT-CHANGELOG.md`](./CONTRACT-CHANGELOG.md).

Article format changes additionally bump `ARTICLE_SCHEMA_VERSION` and add a `migrateArticle` step with a test.

## Integration branch

`feat/integration` is cut from `develop` once both feature branches have merged into it. It switches the frontends to `local` mode and
fixes contract drift, nothing else.
