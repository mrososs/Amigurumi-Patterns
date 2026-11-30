# Article schema

An editorial pattern is **one continuously scrollable article**. There are no rounds, counters, steps or
"next" buttons in the data model. Code: `packages/article-schema`.

## Format

A strict subset of **Tiptap / ProseMirror JSON**, wrapped in a versioned envelope:

```json
{
  "schemaVersion": 1,
  "revision": 7,
  "content": {
    "type": "doc",
    "content": [
      {
        "type": "heading",
        "attrs": { "id": "b_materials", "level": 2 },
        "content": [{ "type": "text", "text": "Materials and tools" }]
      },
      {
        "type": "paragraph",
        "attrs": { "id": "b_intro123" },
        "content": [
          { "type": "text", "text": "R2: " },
          { "type": "text", "text": "inc", "marks": [{ "type": "stitch" }] },
          { "type": "text", "text": " in every stitch (12)" }
        ]
      }
    ]
  }
}
```

- `schemaVersion` changes only when the shape changes; `migrateArticle()` upgrades stored documents.
- `revision` is a monotonic integer incremented on every saved content change by the API. Annotations store the revision they were made on.
- `editor.getJSON()` from Tiptap produces the `content` value directly once the node set below is registered.

### Nodes

| Node                                               | Notes                                                                                                                               |
| -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `heading`                                          | `level` 2 or 3 only. The pattern title is metadata, not a node. Headings feed the table of contents.                                |
| `paragraph`                                        | The default block. `dir`: `auto` (default), `ltr`, `rtl`.                                                                           |
| `bulletList`, `orderedList`                        | Children are `listItem`. List items contain **paragraphs only** (no nested lists), so every instruction row is directly anchorable. |
| `table` → `tableRow` → `tableCell` / `tableHeader` | Cells contain paragraphs.                                                                                                           |
| `image`                                            | `mediaId` (UUID of a media asset), required `alt`, optional plain-text `caption`. No `src` ever.                                    |
| `callout`                                          | "Important instruction". `variant`: `important`, `tip`, `warning`. Contains paragraphs.                                             |

Inline: `text` and `hardBreak`. Marks: `bold`, `italic`, `link` (`href`), `stitch`.

`stitch` marks crochet abbreviations and counts (`sc`, `inc`, `(12)`). The renderer isolates them as LTR
with tabular numerals so they stay readable inside Arabic text. Plain-text offsets ignore marks.

Anything not listed is **rejected**, not stripped: unknown node types, unknown attributes, extra keys,
and any raw-HTML-carrying field.

### Stable block ids

Every identified node (`heading`, `paragraph`, `bulletList`, `orderedList`, `listItem`, `table`,
`tableRow`, `tableCell`, `tableHeader`, `image`, `callout`) carries `attrs.id` matching
`^b_[A-Za-z0-9_-]{8,32}$`.

- Assigned once by the editor (Tiptap `UniqueID` extension configured for these node types) and **never reassigned** on edit.
- Splitting a block keeps the id on the first half and issues a new id for the second; merging keeps the first id. Duplicated or pasted blocks receive fresh ids.
- Ids are unique within a document (validated by the schema). Stability across edits is the editor's job; the API cannot tell a rewritten block from an edited one, so ids are best-effort stable and anchors carry quote and context as a second line of defence.

## Annotations

Highlights and sticky notes hold an `Anchor`:

| Field              | Meaning                                                                         |
| ------------------ | ------------------------------------------------------------------------------- |
| `blockId`          | id of the **text block** (paragraph or heading)                                 |
| `start`, `end`     | UTF-16 offsets into that block's plain text (`hardBreak` = `\n`, marks ignored) |
| `quote`            | the selected text (`end - start` must equal its length)                         |
| `prefix`, `suffix` | up to 32 characters of surrounding text in the same block                       |
| `articleRevision`  | revision the annotation was created against                                     |

`resolveAnchor(article, anchor)` returns:

| status      | When                                                                                                                                                                                     |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `exact`     | the same text is at the same offsets in the same block                                                                                                                                   |
| `relocated` | the quote moved. Same block: exactly one occurrence, or context picks one. Another block: **exactly one** occurrence anywhere whose prefix and suffix still agree (quote ≥ 6 characters) |
| `orphaned`  | everything else: block missing, quote missing, or ambiguous                                                                                                                              |

An `orphaned` annotation is **never attached to a guess**. The mobile app keeps it in the notes list with its
stored quote and a "location changed" label and offers to re-attach manually. Reasonable edits (typos
elsewhere, text inserted before the quote, a block moved, a list re-ordered) survive; rewriting the quoted text does not.

Block offsets assume text is Unicode **NFC-normalised** at save time (editor and API normalise
`text` nodes); implementing that normalisation is tracked for the editor phase.

## Safety (XSS)

1. The document is JSON. Nothing is ever rendered with `innerHTML`/`v-html`; the shared renderer builds
   Vue vnodes from the allow-listed node set, so text is always escaped.
2. Links: absolute `http`, `https`, `mailto`, `tel` only. Rendered with `rel="noopener noreferrer nofollow"` and `target="_blank"` for http(s).
3. Images: only by `mediaId`; the API resolves it to delivery URLs on its own domain. No embeds, iframes, scripts, styles or event attributes exist in the schema.
4. Both the API (on write) and the clients (on read, `safeParseArticle`) validate. A document that fails client validation is shown as an "article unavailable" state, never partially rendered.
5. Annotation bodies are plain text (max 2000 characters), rendered as text.

## Mixed Arabic / English

- Text blocks default to `dir="auto"` so each block takes the direction of its first strong character; the reader column itself follows the pattern `locale` (`rtl` for Arabic).
- Stitch counts and abbreviations use the `stitch` mark (`unicode-bidi: isolate; direction: ltr`).
- Pattern rows keep their original digits (Western digits in English patterns, whatever the author typed in Arabic ones); only UI chrome follows the locale's numeral system.

## Shared renderer

`packages/article-renderer` (Phase 1, frontend track) turns a validated `ArticleDocument` into Vue vnodes.
The mobile Pattern Reader and the dashboard live preview both use it with the same reading tokens, so they cannot drift.
Block ids are emitted as `id` / `data-block-id` attributes for anchoring and the table of contents.
