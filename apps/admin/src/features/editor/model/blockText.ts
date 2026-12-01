import type { JSONContent } from '@tiptap/core';

function textOf(node: JSONContent): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'hardBreak') return ' ';
  return (node.content ?? []).map(textOf).join('');
}

function findById(node: JSONContent, id: string): JSONContent | null {
  if (node.attrs?.id === id) return node;
  for (const child of node.content ?? []) {
    const found = findById(child, id);
    if (found) return found;
  }
  return null;
}

/** A short plain-text label for a block, for the validation list ("Go to: R3: (sc, inc) *6 …"). */
export function blockSnippet(json: JSONContent, id: string, max = 48): string {
  const node = findById(json, id);
  if (!node) return '';
  const text = textOf(node).replace(/\s+/gu, ' ').trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}
