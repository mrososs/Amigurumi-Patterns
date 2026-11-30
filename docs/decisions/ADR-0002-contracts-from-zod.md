# ADR-0002: Zod is the contract; OpenAPI is generated

Status: accepted · 2026-11-30

## Context

Both tracks must agree on every request and response. Hand-written OpenAPI plus hand-written types drift.

## Decision

- `packages/contracts` holds Zod 4 schemas and a typed **route table** (`routes.ts`).
- Types come from `z.infer`. Runtime validation uses the same schemas on both sides.
- `docs/integration/openapi.yaml` (OpenAPI 3.1) is **generated** by `pnpm contracts:generate` using `z.toJSONSchema` and a schema registry (`named()`); CI fails if it is stale.
- Tests assert: unique operation ids, every path variable has a params schema, every body/response is a named component, every `$ref` resolves, every route is documented, private reader routes never appear under `/admin`.
- Offset pagination, a single `ApiError` envelope, UUIDv7 ids, strict objects (unknown fields rejected).

## Consequences

Drift is impossible for shapes; semantics still need the prose docs. The route table lets the API client, mock adapter and Worker be typed per operation id.
OpenAPI consumers (codegen, Postman) work from the generated file.
