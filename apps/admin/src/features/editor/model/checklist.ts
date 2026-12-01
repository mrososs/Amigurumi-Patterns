import type { JSONContent } from '@tiptap/core';
import type { LicenseStatus } from '@amigurumi/contracts';
import type { PatternForm } from './form.ts';
import { countImagesMissingAlt, listImageBlocks } from './images.ts';
import type { ArticleCheck, ArticleIssue } from './issues.ts';

export type ChecklistLevel = 'pass' | 'warn' | 'fail' | 'info';

export type ChecklistId =
  | 'cover'
  | 'text'
  | 'category'
  | 'designer'
  | 'credits'
  | 'article'
  | 'alt'
  | 'blocked'
  | 'licence'
  | 'server'
  | 'protection';

/** Licence of one media asset as far as the dashboard knows. Absent from the server = `unknown`, never confirmed. */
export type LicenceState = LicenseStatus | 'unknown';

export interface MediaLicence {
  id: string;
  state: LicenceState;
}

export interface ChecklistItem {
  id: ChecklistId;
  level: ChecklistLevel;
  /** Number of offending things, for the message. */
  count?: number;
  /** Media behind a `blocked` / `licence` item, so the list can name them. */
  media?: MediaLicence[];
}

export interface ServerValidation {
  valid: boolean;
  errors: readonly { path: string; message: string }[];
  /** The same errors mapped to the block they belong to, where the path allows it. */
  issues?: readonly ArticleIssue[];
}

export interface ChecklistInput {
  form: PatternForm;
  articleJson: JSONContent;
  check: ArticleCheck;
  /** Licence status of every media asset the editor has seen. Ids that are missing here are `unknown`. */
  licenseById: Readonly<Record<string, LicenseStatus>>;
  /** Result of `adminValidateArticle`, once it has run. */
  server: ServerValidation | null;
  /** The server check could not run (network or server error): said so, never reported as passed. */
  serverFailed?: boolean;
}

/** Every media id the pattern uses: cover first, then the article's images in reading order. */
export function usedMediaIds(form: Pick<PatternForm, 'coverMediaId'>, json: JSONContent): string[] {
  const ids = new Set<string>();
  if (form.coverMediaId) ids.add(form.coverMediaId);
  for (const image of listImageBlocks(json)) if (image.mediaId) ids.add(image.mediaId);
  return [...ids];
}

/**
 * The pre-publish checklist.
 * - `fail` blocks publishing: a blocked image, a missing cover, an invalid article, a server rejection.
 * - `warn` on `licence` (licence-check, pending-confirmation or UNKNOWN) allows publishing only after an explicit
 *   acknowledgement; see `needsAcknowledgement`.
 * - `info` is a status line.
 */
export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
  const { form, articleJson, check, licenseById, server, serverFailed = false } = input;
  const level = (ok: boolean): ChecklistLevel => (ok ? 'pass' : 'fail');

  const blocked: MediaLicence[] = [];
  const unconfirmed: MediaLicence[] = [];
  for (const id of usedMediaIds(form, articleJson)) {
    const state: LicenceState = licenseById[id] ?? 'unknown';
    if (state === 'blocked') blocked.push({ id, state });
    else if (state !== 'confirmed') unconfirmed.push({ id, state });
  }

  const missingAlt = countImagesMissingAlt(articleJson);

  const items: ChecklistItem[] = [
    { id: 'cover', level: level(form.coverMediaId !== null) },
    { id: 'text', level: level(form.title.trim() !== '' && form.summary.trim() !== '') },
    { id: 'category', level: level(form.categoryId !== '') },
    { id: 'designer', level: level(form.designerName.trim() !== '') },
    {
      id: 'credits',
      level: form.credits.length > 0 || form.designerUrl.trim() !== '' ? 'pass' : 'warn',
    },
    { id: 'article', level: level(check.valid), count: check.valid ? 0 : check.issues.length },
    { id: 'alt', level: level(missingAlt === 0), count: missingAlt },
    {
      id: 'blocked',
      level: blocked.length > 0 ? 'fail' : 'pass',
      count: blocked.length,
      media: blocked,
    },
    {
      id: 'licence',
      level: unconfirmed.length > 0 ? 'warn' : 'pass',
      count: unconfirmed.length,
      media: unconfirmed,
    },
  ];
  if (server) {
    items.push({
      id: 'server',
      level: level(server.valid),
      count: server.valid ? 0 : server.errors.length,
    });
  } else if (serverFailed) items.push({ id: 'server', level: 'warn' });
  items.push({ id: 'protection', level: 'info' });
  return items;
}

/** True when a licence warning must be ticked before the pattern can go out. */
export function needsAcknowledgement(items: readonly ChecklistItem[]): boolean {
  return items.some((item) => item.id === 'licence' && item.level === 'warn');
}

/** Publishing is blocked by any error, and by an unacknowledged licence warning. */
export function isBlocked(items: readonly ChecklistItem[], acknowledged = false): boolean {
  return (
    items.some((item) => item.level === 'fail') || (needsAcknowledgement(items) && !acknowledged)
  );
}
