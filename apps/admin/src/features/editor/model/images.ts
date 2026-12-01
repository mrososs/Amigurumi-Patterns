import type { JSONContent } from '@tiptap/core';

export interface ImageBlock {
  blockId: string | null;
  mediaId: string;
  alt: string;
}

/** Every image block of an editor document, in reading order (images are top-level blocks). */
export function listImageBlocks(json: JSONContent): ImageBlock[] {
  const out: ImageBlock[] = [];
  const visit = (node: JSONContent) => {
    if (node.type === 'image') {
      const attrs = node.attrs ?? {};
      out.push({
        blockId: typeof attrs.id === 'string' ? attrs.id : null,
        mediaId: typeof attrs.mediaId === 'string' ? attrs.mediaId : '',
        alt: typeof attrs.alt === 'string' ? attrs.alt : '',
      });
    }
    for (const child of node.content ?? []) visit(child);
  };
  visit(json);
  return out;
}

export function countImagesMissingAlt(json: JSONContent): number {
  return listImageBlocks(json).filter((image) => image.alt.trim() === '').length;
}
