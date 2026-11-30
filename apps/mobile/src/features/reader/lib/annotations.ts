import {
  listTextBlocks,
  resolveAnchor,
  type Anchor,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { RenderedAnnotation } from '@amigurumi/article-renderer';
import type { Highlight, HighlightColor, StickyNote } from '@amigurumi/contracts';

/**
 * - `exact`: same text at the same place. `relocated`: found again at another place after an edit.
 * - `orphaned`: the text is gone or ambiguous (never attached to a guess).
 * - `unavailable`: the pattern itself cannot be read (unpublished, archived, removed), so nothing can be resolved.
 */
export type AnnotationStatus = 'exact' | 'relocated' | 'orphaned' | 'unavailable';

/** One highlight or note, ready for the notes lists and (unless orphaned) the article. */
export interface AnnotationEntry {
  id: string;
  kind: 'highlight' | 'note';
  color: HighlightColor;
  anchor: Anchor;
  /** Note text; `null` for a plain highlight. */
  body: string | null;
  createdAt: string;
  updatedAt: string | null;
  status: AnnotationStatus;
  /** The article was edited since the annotation was made (its `articleRevision` differs from the current one). */
  outdated: boolean;
  /** Where it lives in the CURRENT article; `null` when orphaned (never a guess). */
  location: { blockId: string; start: number; end: number } | null;
}

export interface ResolvedAnnotations {
  /** Everything, in article order; orphaned entries last. */
  entries: AnnotationEntry[];
  /** Only what may be drawn on the article: exact and relocated, never orphaned. */
  rendered: RenderedAnnotation[];
}

interface Source {
  id: string;
  kind: 'highlight' | 'note';
  color: HighlightColor;
  anchor: Anchor;
  body: string | null;
  createdAt: string;
  updatedAt: string | null;
}

function sourcesOf(highlights: readonly Highlight[], notes: readonly StickyNote[]): Source[] {
  return [
    ...highlights.map((h): Source => ({
      id: h.id,
      kind: 'highlight',
      color: h.color,
      anchor: h.anchor,
      body: null,
      createdAt: h.createdAt,
      updatedAt: null,
    })),
    ...notes.map((n): Source => ({
      id: n.id,
      kind: 'note',
      color: n.color,
      anchor: n.anchor,
      body: n.body,
      createdAt: n.createdAt,
      updatedAt: n.updatedAt,
    })),
  ];
}

/**
 * Re-find every saved highlight and note in the current article with `resolveAnchor`.
 * - `exact` and `relocated` annotations are drawn at their (new) place.
 * - `orphaned` ones (quoted text edited away) are NEVER drawn; they stay in `entries` with their stored quote so
 *   the notes list can show them with a "location changed" label.
 */
export function resolveAnnotations(
  article: ArticleDocument | null,
  highlights: readonly Highlight[],
  notes: readonly StickyNote[],
): ResolvedAnnotations {
  const order = new Map((article ? listTextBlocks(article) : []).map((b, index) => [b.id, index]));

  const entries = sourcesOf(highlights, notes).map((source): AnnotationEntry => {
    // Without a readable article (pattern unpublished or removed) nothing can be placed: keep the stored quote only.
    if (!article) return { ...source, status: 'unavailable', outdated: false, location: null };
    const outdated = source.anchor.articleRevision !== article.revision;
    const resolved = resolveAnchor(article, source.anchor);
    if (resolved.status === 'orphaned') {
      return { ...source, status: 'orphaned', outdated, location: null };
    }
    return {
      ...source,
      status: resolved.status,
      outdated,
      location: { blockId: resolved.blockId, start: resolved.start, end: resolved.end },
    };
  });

  const position = (e: AnnotationEntry): [number, number] =>
    e.location
      ? [order.get(e.location.blockId) ?? Number.MAX_SAFE_INTEGER, e.location.start]
      : [Number.MAX_SAFE_INTEGER, 0];

  entries.sort((a, b) => {
    const [ab, as] = position(a);
    const [bb, bs] = position(b);
    return ab - bb || as - bs || a.createdAt.localeCompare(b.createdAt);
  });

  // Later annotations draw on top of earlier ones (the renderer shows the last), so order by creation time.
  const rendered = [...entries]
    .filter(
      (e): e is AnnotationEntry & { location: NonNullable<AnnotationEntry['location']> } =>
        e.location !== null,
    )
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map((e): RenderedAnnotation => ({
      id: e.id,
      kind: e.kind,
      blockId: e.location.blockId,
      start: e.location.start,
      end: e.location.end,
      color: e.color,
    }));

  return { entries, rendered };
}

/** Case-insensitive match of a search text against the quote and the note body. */
export function matchesAnnotation(entry: AnnotationEntry, query: string): boolean {
  const needle = query.trim().toLocaleLowerCase();
  if (!needle) return true;
  return (
    entry.anchor.quote.toLocaleLowerCase().includes(needle) ||
    (entry.body?.toLocaleLowerCase().includes(needle) ?? false)
  );
}
