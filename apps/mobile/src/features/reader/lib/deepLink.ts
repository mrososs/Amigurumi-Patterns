import { BlockIdSchema } from '@amigurumi/article-schema';
import type { LocationQuery, RouteLocationRaw } from 'vue-router';

/**
 * Where the reader should land when opened from a note or highlight:
 * `/pattern/<id>?block=<blockId>&start=<n>&end=<n>&annotation=<id>`.
 */
export interface ReaderTarget {
  blockId: string;
  start: number | null;
  end: number | null;
  annotationId: string | null;
}

export function readerLocation(
  patternId: string,
  target?: Partial<ReaderTarget>,
): RouteLocationRaw {
  const path = `/pattern/${patternId}`;
  if (!target?.blockId) return { path };
  const query: Record<string, string> = { block: target.blockId };
  if (typeof target.start === 'number') query.start = String(target.start);
  if (typeof target.end === 'number') query.end = String(target.end);
  if (target.annotationId) query.annotation = target.annotationId;
  return { path, query };
}

function single(value: LocationQuery[string] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' ? first : null;
}

function toOffset(value: string | null): number | null {
  if (value === null || !/^\d{1,7}$/.test(value)) return null;
  return Number(value);
}

/** Parses and validates the query; anything malformed is ignored rather than trusted. */
export function parseReaderTarget(query: LocationQuery): ReaderTarget | null {
  const block = single(query.block);
  if (!block || !BlockIdSchema.safeParse(block).success) return null;
  const annotation = single(query.annotation);
  return {
    blockId: block,
    start: toOffset(single(query.start)),
    end: toOffset(single(query.end)),
    annotationId: annotation && /^[0-9a-f-]{36}$/i.test(annotation) ? annotation : null,
  };
}
