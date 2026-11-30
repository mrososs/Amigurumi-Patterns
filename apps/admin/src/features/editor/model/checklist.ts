import type { JSONContent } from '@tiptap/core';
import type { LicenseStatus } from '@amigurumi/contracts';
import type { PatternForm } from './form.ts';
import { countImagesMissingAlt, listImageBlocks } from './images.ts';
import type { ArticleCheck } from './issues.ts';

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

export interface ChecklistItem {
  id: ChecklistId;
  level: ChecklistLevel;
  /** Number of offending things, for the message. */
  count?: number;
}

export interface ServerValidation {
  valid: boolean;
  errors: readonly { path: string; message: string }[];
}

export interface ChecklistInput {
  form: PatternForm;
  articleJson: JSONContent;
  check: ArticleCheck;
  /** Licence status of media the editor has seen (media library pages). */
  licenseById: Readonly<Record<string, LicenseStatus>>;
  /** Result of `adminValidateArticle`, once it has run. */
  server: ServerValidation | null;
}

/** Licences that the production API will not accept on a published pattern, but that are not outright forbidden. */
const NEEDS_CONFIRMATION: ReadonlySet<LicenseStatus> = new Set([
  'licence-check',
  'pending-confirmation',
]);

/**
 * The pre-publish checklist. `fail` blocks publishing, `warn` does not (the owner decides), `info` is a status line.
 * `blocked` media is an error; `licence-check` / `pending-confirmation` media is a warning.
 */
export function buildChecklist(input: ChecklistInput): ChecklistItem[] {
  const { form, articleJson, check, licenseById, server } = input;
  const level = (ok: boolean): ChecklistLevel => (ok ? 'pass' : 'fail');

  const usedMedia = new Set(listImageBlocks(articleJson).map((image) => image.mediaId));
  if (form.coverMediaId) usedMedia.add(form.coverMediaId);
  let blocked = 0;
  let needsConfirmation = 0;
  let unknown = 0;
  for (const id of usedMedia) {
    const status = licenseById[id];
    if (status === undefined) unknown += 1;
    else if (status === 'blocked') blocked += 1;
    else if (NEEDS_CONFIRMATION.has(status)) needsConfirmation += 1;
  }

  const missingAlt = countImagesMissingAlt(articleJson);
  const licenceCount = needsConfirmation + unknown;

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
    { id: 'blocked', level: blocked > 0 ? 'fail' : 'pass', count: blocked },
    { id: 'licence', level: licenceCount > 0 ? 'warn' : 'pass', count: licenceCount },
  ];
  if (server) {
    items.push({
      id: 'server',
      level: level(server.valid),
      count: server.valid ? 0 : server.errors.length,
    });
  }
  items.push({ id: 'protection', level: 'info' });
  return items;
}

export function isBlocked(items: readonly ChecklistItem[]): boolean {
  return items.some((item) => item.level === 'fail');
}
