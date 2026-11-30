import type {
  ArticleDocument,
  BlockNode,
  HeadingNode,
  InlineNode,
  ParagraphNode,
} from './document.ts';

/** A paragraph or heading: the only nodes that directly contain text and can hold an annotation. */
export type TextBlock = ParagraphNode | HeadingNode;

export interface TextBlockEntry {
  id: string;
  node: TextBlock;
  text: string;
}

/** Plain text of inline nodes. `hardBreak` becomes `\n`. Offsets everywhere are UTF-16 code units of this string. */
export function inlineText(nodes: readonly InlineNode[]): string {
  let out = '';
  for (const n of nodes) out += n.type === 'text' ? n.text : '\n';
  return out;
}

export function blockText(node: TextBlock): string {
  return inlineText(node.content ?? []);
}

function visit(block: BlockNode | ParagraphNode, out: TextBlockEntry[]): void {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
      out.push({ id: block.attrs.id, node: block, text: blockText(block) });
      return;
    case 'bulletList':
    case 'orderedList':
      for (const item of block.content) for (const p of item.content) visit(p, out);
      return;
    case 'table':
      for (const row of block.content)
        for (const cell of row.content) for (const p of cell.content) visit(p, out);
      return;
    case 'callout':
      for (const p of block.content) visit(p, out);
      return;
    case 'image':
      return;
  }
}

/** Every annotatable text block in reading order. */
export function listTextBlocks(article: ArticleDocument): TextBlockEntry[] {
  const out: TextBlockEntry[] = [];
  for (const block of article.content.content) visit(block, out);
  return out;
}

export interface TocEntry {
  id: string;
  level: 2 | 3;
  text: string;
}

/** Headings for the table of contents. */
export function extractToc(article: ArticleDocument): TocEntry[] {
  return listTextBlocks(article).flatMap(({ node, id, text }) =>
    node.type === 'heading' ? [{ id, level: node.attrs.level, text }] : [],
  );
}

/** Roughly 190 words per minute; never less than one minute. */
export function estimateReadingMinutes(article: ArticleDocument): number {
  const words = listTextBlocks(article).reduce(
    (sum, { text }) => sum + (text.trim() ? text.trim().split(/\s+/u).length : 0),
    0,
  );
  return Math.max(1, Math.ceil(words / 190));
}
