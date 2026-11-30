import type { JSONContent } from '@tiptap/core';
import { ARTICLE_SCHEMA_VERSION } from '@amigurumi/article-schema';

type Attrs = Record<string, unknown>;

/** A document-shaped value that has NOT been validated yet. Run it through `checkArticle`. */
export interface ArticleCandidate {
  schemaVersion: typeof ARTICLE_SCHEMA_VERSION;
  revision: number;
  content: { type: 'doc'; content: unknown[] };
}

const BLOCK_ATTRS: Record<string, readonly string[]> = {
  paragraph: ['id', 'dir'],
  heading: ['id', 'level', 'dir'],
  bulletList: ['id'],
  orderedList: ['id', 'start'],
  listItem: ['id'],
  table: ['id'],
  tableRow: ['id'],
  tableCell: ['id'],
  tableHeader: ['id'],
  image: ['id', 'mediaId', 'alt', 'caption'],
  callout: ['id', 'variant'],
};

function isEmpty(value: unknown): boolean {
  return value === null || value === undefined || value === '';
}

/** Keeps only the attributes the article schema knows for this node type, drops empty and default values. */
function projectAttrs(type: string, attrs: Attrs | undefined): Attrs | undefined {
  const allowed = BLOCK_ATTRS[type];
  if (!allowed) return undefined;
  const out: Attrs = {};
  for (const name of allowed) {
    const value = attrs?.[name];
    if (isEmpty(value)) continue;
    if (name === 'dir' && value === 'auto') continue;
    if (name === 'start' && value === 1) continue;
    out[name] = value;
  }
  return out;
}

function convertMark(mark: { type: string; attrs?: Attrs }): unknown {
  if (mark.type === 'link') return { type: 'link', attrs: { href: mark.attrs?.href ?? '' } };
  // Unknown marks are passed through by name so validation rejects them instead of hiding them.
  return { type: mark.type };
}

function convertText(node: JSONContent): unknown {
  const text = (node.text ?? '').normalize('NFC');
  if (text.length === 0) return null;
  const marks = (node.marks ?? []).map((m) => convertMark({ type: m.type, attrs: m.attrs }));
  return marks.length > 0 ? { type: 'text', text, marks } : { type: 'text', text };
}

function convertChildren(node: JSONContent): unknown[] {
  return (node.content ?? []).map(convertNode).filter((child) => child !== null);
}

function convertNode(node: JSONContent): unknown {
  const type = node.type ?? '';
  if (type === 'text') return convertText(node);
  if (type === 'hardBreak') return { type: 'hardBreak' };

  const out: Record<string, unknown> = { type };
  const attrs = projectAttrs(type, node.attrs);
  if (attrs) out.attrs = attrs;
  if (type === 'image') return out;
  const children = convertChildren(node);
  if (children.length > 0) out.content = children;
  return out;
}

function isBlankParagraph(node: JSONContent): boolean {
  return (
    node.type === 'paragraph' && (node.content ?? []).every((n) => n.type === 'text' && !n.text)
  );
}

/**
 * Projects Tiptap's `getJSON()` onto the shared article document.
 * - attributes outside the schema (table spans, list `type`, link `target`…) are not copied;
 * - text is NFC-normalised;
 * - blank top-level paragraphs (the trailing node, double Enter) are dropped, empty paragraphs inside
 *   lists, cells and callouts are kept because the schema requires them.
 * Anything the schema does not allow (unknown node or mark) is kept by name so validation rejects it.
 */
export function editorJsonToArticle(json: JSONContent, revision: number): ArticleCandidate {
  const blocks = (json.content ?? []).filter((node) => !isBlankParagraph(node)).map(convertNode);
  return {
    schemaVersion: ARTICLE_SCHEMA_VERSION,
    revision,
    content: { type: 'doc', content: blocks },
  };
}
