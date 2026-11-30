# ADR-0006: Client photographs are not committed while the repository is public

Status: accepted (provisional) · 2026-11-30

## Context

The GitHub repository `mrososs/Amigurumi-Patterns` is **public**. Every photograph and brand file in the design is client material whose written
permission is still pending (see `docs/design/ASSETS.md`); one carries a third-party watermark; several depict third-party characters.
A commit to a public repository is effectively irreversible.

## Decision

- Photographs, brand files and cut-outs stay in `assets-private/` (git-ignored). The committed record is `docs/design/ASSETS.md` (names, source, status, hash).
- Code refers to assets through a typed manifest with graceful fallbacks, so a fresh clone builds and runs without the files (neutral placeholders, clearly labelled). Real art appears when `assets-private/` is present.
- When the client confirms rights **or the repository is made private**, confirmed assets move to `packages/ui/assets/` and are committed.
- Watermarked and licence-check assets must never reach a release build; the API enforces `license.status = confirmed` for publishing in production.

## Open decision for the project owner

Make the repository private (recommended for client material) or accept placeholders in the public tree.
