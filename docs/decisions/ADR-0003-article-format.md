# ADR-0003: Article format

Status: accepted · 2026-11-30

## Context

Patterns are editorial articles, written in Tiptap, rendered identically in the mobile reader and the dashboard preview, annotated by readers, and edited over time.

## Decision

- Store **Tiptap/ProseMirror JSON**, restricted to a strict allow-list of nodes, marks and attributes, in a versioned envelope `{ schemaVersion, revision, content }`.
- Every block node has a stable `attrs.id` (`b_…`). Annotations anchor to a **text block id + UTF-16 offsets + quote + prefix/suffix + article revision**.
- Resolution is deterministic and conservative: exact → relocated (single confident match) → orphaned. Never attach to a guess.
- The schema is the sanitiser (reject, don't strip). Rendering builds vnodes, never HTML strings. Images are `mediaId` references; links are protocol-allow-listed.
- List items hold paragraphs only (no nested lists); tables hold paragraphs only. This keeps every instruction row anchorable.
- A `stitch` mark isolates crochet abbreviations and counts in mixed-direction text.

## Rejected

- _HTML or Markdown storage:_ needs a sanitiser on every read, no stable ids, fragile anchors.
- _Blocks as rows in D1:_ the document is read and written whole; row-level storage adds joins and no reader.
- _Offsets alone for anchors:_ break on the first edit above the selection.
- _Fuzzy matching with a similarity threshold:_ risks silently attaching a note to the wrong instruction, which is the one failure the product cannot afford.

## Consequences

Editor must configure `UniqueID` for the listed node types and normalise text to NFC. A schema change needs `schemaVersion` + `migrateArticle`.
