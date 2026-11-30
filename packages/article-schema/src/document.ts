import { z } from 'zod';

/** Bump when the stored document shape changes and add a step to `migrateArticle`. */
export const ARTICLE_SCHEMA_VERSION = 1 as const;

/** Stable block identifier. Assigned once by the editor and never reused or reassigned. */
export const BlockIdSchema = z.string().regex(/^b_[A-Za-z0-9_-]{8,32}$/, 'Invalid block id');
export type BlockId = z.infer<typeof BlockIdSchema>;

const SAFE_PROTOCOLS = new Set(['http:', 'https:', 'mailto:', 'tel:']);

/** Only absolute URLs with an allow-listed protocol are accepted. `javascript:` and `data:` never pass. */
export function isSafeUrl(value: string): boolean {
  try {
    return SAFE_PROTOCOLS.has(new URL(value).protocol);
  } catch {
    return false;
  }
}

const SafeUrlSchema = z.string().max(2048).refine(isSafeUrl, 'Unsafe or invalid URL');

export const DirSchema = z.enum(['auto', 'ltr', 'rtl']);

// ── Inline ────────────────────────────────────────────────────────────────

export const MarkSchema = z.discriminatedUnion('type', [
  z.strictObject({ type: z.literal('bold') }),
  z.strictObject({ type: z.literal('italic') }),
  /** Crochet abbreviation or stitch count (`sc`, `inc`, `(12)`): rendered LTR-isolated. */
  z.strictObject({ type: z.literal('stitch') }),
  z.strictObject({
    type: z.literal('link'),
    attrs: z.strictObject({ href: SafeUrlSchema }),
  }),
]);
export type Mark = z.infer<typeof MarkSchema>;

export const TextNodeSchema = z.strictObject({
  type: z.literal('text'),
  text: z.string().min(1).max(10_000),
  marks: z
    .array(MarkSchema)
    .max(4)
    .refine((marks) => new Set(marks.map((m) => m.type)).size === marks.length, 'Duplicate mark')
    .optional(),
});
export type TextNode = z.infer<typeof TextNodeSchema>;

export const HardBreakNodeSchema = z.strictObject({ type: z.literal('hardBreak') });
export type HardBreakNode = z.infer<typeof HardBreakNodeSchema>;

export const InlineNodeSchema = z.discriminatedUnion('type', [TextNodeSchema, HardBreakNodeSchema]);
export type InlineNode = z.infer<typeof InlineNodeSchema>;

const inlineContent = z.array(InlineNodeSchema).max(500).optional();

// ── Blocks ────────────────────────────────────────────────────────────────

export const ParagraphNodeSchema = z.strictObject({
  type: z.literal('paragraph'),
  attrs: z.strictObject({ id: BlockIdSchema, dir: DirSchema.optional() }),
  content: inlineContent,
});
export type ParagraphNode = z.infer<typeof ParagraphNodeSchema>;

export const HeadingNodeSchema = z.strictObject({
  type: z.literal('heading'),
  attrs: z.strictObject({
    id: BlockIdSchema,
    level: z.union([z.literal(2), z.literal(3)]),
    dir: DirSchema.optional(),
  }),
  content: inlineContent,
});
export type HeadingNode = z.infer<typeof HeadingNodeSchema>;

/** List items hold paragraphs only (no nested lists) so every instruction row is directly anchorable. */
export const ListItemNodeSchema = z.strictObject({
  type: z.literal('listItem'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: z.array(ParagraphNodeSchema).min(1).max(20),
});
export type ListItemNode = z.infer<typeof ListItemNodeSchema>;

export const BulletListNodeSchema = z.strictObject({
  type: z.literal('bulletList'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: z.array(ListItemNodeSchema).min(1).max(200),
});
export type BulletListNode = z.infer<typeof BulletListNodeSchema>;

export const OrderedListNodeSchema = z.strictObject({
  type: z.literal('orderedList'),
  attrs: z.strictObject({ id: BlockIdSchema, start: z.number().int().min(0).max(9999).optional() }),
  content: z.array(ListItemNodeSchema).min(1).max(200),
});
export type OrderedListNode = z.infer<typeof OrderedListNodeSchema>;

const cellContent = z.array(ParagraphNodeSchema).min(1).max(10);

export const TableCellNodeSchema = z.strictObject({
  type: z.literal('tableCell'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: cellContent,
});
export const TableHeaderNodeSchema = z.strictObject({
  type: z.literal('tableHeader'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: cellContent,
});
export const TableRowNodeSchema = z.strictObject({
  type: z.literal('tableRow'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: z
    .array(z.discriminatedUnion('type', [TableCellNodeSchema, TableHeaderNodeSchema]))
    .min(1)
    .max(12),
});
export const TableNodeSchema = z.strictObject({
  type: z.literal('table'),
  attrs: z.strictObject({ id: BlockIdSchema }),
  content: z.array(TableRowNodeSchema).min(1).max(100),
});
export type TableNode = z.infer<typeof TableNodeSchema>;

/**
 * Images reference a media asset by id. The article never embeds a URL: the API resolves
 * `mediaId` to delivery URLs, so a document can never smuggle in an arbitrary `src`.
 */
export const ImageNodeSchema = z.strictObject({
  type: z.literal('image'),
  attrs: z.strictObject({
    id: BlockIdSchema,
    mediaId: z.uuid(),
    alt: z.string().min(1).max(300),
    caption: z.string().max(300).optional(),
  }),
});
export type ImageNode = z.infer<typeof ImageNodeSchema>;

export const CalloutVariantSchema = z.enum(['important', 'tip', 'warning']);

/** "Important instruction" block. */
export const CalloutNodeSchema = z.strictObject({
  type: z.literal('callout'),
  attrs: z.strictObject({ id: BlockIdSchema, variant: CalloutVariantSchema }),
  content: z.array(ParagraphNodeSchema).min(1).max(20),
});
export type CalloutNode = z.infer<typeof CalloutNodeSchema>;

export const BlockNodeSchema = z.discriminatedUnion('type', [
  HeadingNodeSchema,
  ParagraphNodeSchema,
  BulletListNodeSchema,
  OrderedListNodeSchema,
  TableNodeSchema,
  ImageNodeSchema,
  CalloutNodeSchema,
]);
export type BlockNode = z.infer<typeof BlockNodeSchema>;

export const DocNodeSchema = z.strictObject({
  type: z.literal('doc'),
  content: z.array(BlockNodeSchema).min(1).max(500),
});
export type DocNode = z.infer<typeof DocNodeSchema>;

// ── Envelope ──────────────────────────────────────────────────────────────

/** Walks every node that carries `attrs.id` (depth-first, document order). */
export function collectIdentifiedNodes(
  node: unknown,
  out: { type: string; id: string }[] = [],
): { type: string; id: string }[] {
  if (typeof node !== 'object' || node === null) return out;
  const record = node as { type?: unknown; attrs?: { id?: unknown }; content?: unknown };
  if (typeof record.type === 'string' && typeof record.attrs?.id === 'string') {
    out.push({ type: record.type, id: record.attrs.id });
  }
  if (Array.isArray(record.content)) {
    for (const child of record.content) collectIdentifiedNodes(child, out);
  }
  return out;
}

export const ArticleDocumentSchema = z
  .strictObject({
    schemaVersion: z.literal(ARTICLE_SCHEMA_VERSION),
    /** Monotonic counter incremented on every saved content change. Annotations record the revision they were made on. */
    revision: z.number().int().min(1),
    content: DocNodeSchema,
  })
  .superRefine((article, ctx) => {
    const seen = new Set<string>();
    for (const { id } of collectIdentifiedNodes(article.content)) {
      if (seen.has(id)) {
        ctx.addIssue({ code: 'custom', message: `Duplicate block id ${id}`, path: ['content'] });
        return;
      }
      seen.add(id);
    }
  });
export type ArticleDocument = z.infer<typeof ArticleDocumentSchema>;

/**
 * Validate untrusted article JSON (editor output, API request body, stored row).
 * The strict schema is the sanitiser: unknown node types, unknown attributes, unsafe URLs
 * and raw HTML-bearing fields are rejected rather than stripped silently.
 */
export function parseArticle(input: unknown): ArticleDocument {
  return ArticleDocumentSchema.parse(migrateArticle(input));
}

export function safeParseArticle(input: unknown) {
  return ArticleDocumentSchema.safeParse(migrateArticle(input));
}

/** Upgrades older stored documents. Version 1 is current, so this is the identity for now. */
export function migrateArticle(input: unknown): unknown {
  return input;
}
