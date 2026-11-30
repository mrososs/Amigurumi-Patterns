import type { ArticleDocument } from '@amigurumi/article-schema';
import { changedFields, formToFields, type PatternForm, type WireFields } from './form.ts';

/** The API increments `article.revision` on every saved content change; a client sends `expected + 1`. */
export function nextRevision(expectedRevision: number): number {
  return expectedRevision + 1;
}

/** The article as it must be sent: same content, revision = expected + 1. */
export function withNextRevision(
  article: ArticleDocument,
  expectedRevision: number,
): ArticleDocument {
  return { ...article, revision: nextRevision(expectedRevision) };
}

/** Stable signature of an article's content (the revision is bookkeeping, not content). */
export function contentSignature(article: ArticleDocument): string {
  return JSON.stringify(article.content);
}

export interface SavedSnapshot {
  fields: WireFields;
  contentSig: string;
}

export type SaveRequest =
  | { kind: 'create'; body: WireFields & { article: ArticleDocument } }
  | {
      kind: 'update';
      body: Partial<WireFields> & { article?: ArticleDocument; expectedRevision: number };
    }
  | { kind: 'none' };

export interface SaveRequestInput {
  /** `null` for a pattern that has not been created yet. */
  patternId: string | null;
  form: PatternForm;
  article: ArticleDocument;
  /** `article.revision` of the stored pattern this edit is based on. */
  expectedRevision: number;
  saved: SavedSnapshot | null;
  /** Send every field and the article even if unchanged ("keep mine" after a conflict). */
  force?: boolean;
}

/**
 * Builds the smallest request that persists the edit.
 * - New pattern: `POST` with `article.revision = 1`.
 * - Existing: `PATCH` with only the changed fields and `expectedRevision`; the article is included (with
 *   `revision = expectedRevision + 1`) only when its content changed, so metadata-only saves never bump the revision.
 */
export function buildSaveRequest(input: SaveRequestInput): SaveRequest {
  const fields = formToFields(input.form);
  if (input.patternId === null) {
    return { kind: 'create', body: { ...fields, article: { ...input.article, revision: 1 } } };
  }
  const force = input.force === true;
  const changed = force ? fields : changedFields(fields, input.saved?.fields ?? null);
  const contentChanged = force || input.saved?.contentSig !== contentSignature(input.article);
  if (Object.keys(changed).length === 0 && !contentChanged) return { kind: 'none' };
  return {
    kind: 'update',
    body: {
      ...changed,
      ...(contentChanged
        ? { article: withNextRevision(input.article, input.expectedRevision) }
        : {}),
      expectedRevision: input.expectedRevision,
    },
  };
}
