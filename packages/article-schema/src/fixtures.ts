import type {
  ArticleDocument,
  BlockNode,
  HeadingNode,
  InlineNode,
  ListItemNode,
  ParagraphNode,
} from './document.ts';

/**
 * Small builders for hand-written documents in tests and mock fixtures.
 * Ids are derived from a caller-supplied slug so fixtures stay stable and readable.
 */
export function blockId(slug: string): string {
  return `b_${slug
    .replace(/[^A-Za-z0-9_-]/g, '_')
    .padEnd(8, '_')
    .slice(0, 32)}`;
}

export function text(value: string, marks?: ('bold' | 'italic' | 'stitch')[]): InlineNode {
  return marks?.length
    ? { type: 'text', text: value, marks: marks.map((type) => ({ type })) }
    : { type: 'text', text: value };
}

export function paragraph(slug: string, content: string | InlineNode[]): ParagraphNode {
  return {
    type: 'paragraph',
    attrs: { id: blockId(slug) },
    content: typeof content === 'string' ? [text(content)] : content,
  };
}

export function heading(slug: string, level: 2 | 3, value: string): HeadingNode {
  return { type: 'heading', attrs: { id: blockId(slug), level }, content: [text(value)] };
}

export function listItem(slug: string, content: string | InlineNode[]): ListItemNode {
  return {
    type: 'listItem',
    attrs: { id: blockId(`${slug}_li`) },
    content: [paragraph(slug, content)],
  };
}

export function orderedList(slug: string, items: [slug: string, content: string][]): BlockNode {
  return {
    type: 'orderedList',
    attrs: { id: blockId(slug) },
    content: items.map(([s, c]) => listItem(s, c)),
  };
}

export function article(blocks: BlockNode[], revision = 1): ArticleDocument {
  return { schemaVersion: 1, revision, content: { type: 'doc', content: blocks } };
}
