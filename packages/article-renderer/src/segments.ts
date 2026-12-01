import type { InlineNode, Mark } from '@amigurumi/article-schema';

export type AnnotationKind = 'highlight' | 'note';
export type HighlightColorName = 'yellow' | 'pink' | 'green' | 'blue' | 'lilac';

/** An annotation already resolved against the current article (see `resolveAnchor`). */
export interface RenderedAnnotation {
  id: string;
  kind: AnnotationKind;
  blockId: string;
  start: number;
  end: number;
  color: HighlightColorName;
}

export type Segment =
  | {
      kind: 'text';
      text: string;
      marks: readonly Mark[];
      annotations: readonly RenderedAnnotation[];
    }
  | { kind: 'break' };

/**
 * Splits inline content at every annotation boundary.
 * Offsets are UTF-16 offsets into the block's plain text (`hardBreak` counts as one `\n`), exactly as in `@amigurumi/article-schema`.
 */
export function segmentInline(
  content: readonly InlineNode[] | undefined,
  annotations: readonly RenderedAnnotation[],
): Segment[] {
  const out: Segment[] = [];
  let cursor = 0;

  for (const node of content ?? []) {
    if (node.type === 'hardBreak') {
      out.push({ kind: 'break' });
      cursor += 1;
      continue;
    }

    const nodeStart = cursor;
    const nodeEnd = cursor + node.text.length;
    cursor = nodeEnd;

    const cuts = new Set<number>([nodeStart, nodeEnd]);
    for (const a of annotations) {
      if (a.end <= nodeStart || a.start >= nodeEnd) continue;
      cuts.add(Math.max(a.start, nodeStart));
      cuts.add(Math.min(a.end, nodeEnd));
    }
    const points = [...cuts].sort((x, y) => x - y);

    for (let i = 0; i < points.length - 1; i += 1) {
      const from = points[i] as number;
      const to = points[i + 1] as number;
      if (to <= from) continue;
      out.push({
        kind: 'text',
        text: node.text.slice(from - nodeStart, to - nodeStart),
        marks: node.marks ?? [],
        annotations: annotations.filter((a) => a.start < to && a.end > from),
      });
    }
  }
  return out;
}
