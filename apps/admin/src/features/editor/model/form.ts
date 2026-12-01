import type { CallInput } from '@amigurumi/api-client';
import type { AdminPattern, Difficulty, Locale, PatternStatus } from '@amigurumi/contracts';
import { slugProblem } from './slug.ts';

type CreateBody = NonNullable<CallInput<'adminCreatePattern'>['body']>;

export interface CreditForm {
  /** Local key so repeated rows keep their identity while editing. */
  key: string;
  label: string;
  url: string;
}

/** Everything the metadata panel edits. Strings are raw input; empty URLs mean `null` on the wire. */
export interface PatternForm {
  title: string;
  slug: string;
  /** False while the slug still follows the title. */
  slugTouched: boolean;
  locale: Locale;
  summary: string;
  coverMediaId: string | null;
  categoryId: string;
  tagIds: string[];
  difficulty: Difficulty;
  designerName: string;
  designerUrl: string;
  credits: CreditForm[];
  protected: boolean;
}

export type FormField =
  | 'title'
  | 'slug'
  | 'summary'
  | 'categoryId'
  | 'designerName'
  | 'designerUrl'
  | 'credits'
  | 'tagIds';

export type FormIssueCode =
  'required' | 'slug_invalid' | 'too_long' | 'url_invalid' | 'credit_label' | 'too_many';

export interface FormIssue {
  field: FormField;
  code: FormIssueCode;
}

let creditCounter = 0;
export function newCreditKey(): string {
  creditCounter += 1;
  return `credit-${creditCounter}`;
}

export function emptyForm(defaults: Partial<PatternForm> = {}): PatternForm {
  return {
    title: '',
    slug: '',
    slugTouched: false,
    locale: 'ar',
    summary: '',
    coverMediaId: null,
    categoryId: '',
    tagIds: [],
    difficulty: 'beginner',
    designerName: '',
    designerUrl: '',
    credits: [],
    protected: true,
    ...defaults,
  };
}

export function formFromPattern(pattern: AdminPattern): PatternForm {
  return {
    title: pattern.title,
    slug: pattern.slug,
    slugTouched: true,
    locale: pattern.locale,
    summary: pattern.summary,
    coverMediaId: pattern.coverMediaId,
    categoryId: pattern.categoryId,
    tagIds: [...pattern.tagIds],
    difficulty: pattern.difficulty,
    designerName: pattern.designer.name,
    designerUrl: pattern.designer.url ?? '',
    credits: pattern.credits.map((credit) => ({
      key: newCreditKey(),
      label: credit.label,
      url: credit.url ?? '',
    })),
    protected: pattern.protected,
  };
}

/** Empty, or an absolute http(s) address. */
export function validUrl(value: string): boolean {
  const text = value.trim();
  if (text === '') return true;
  try {
    const url = new URL(text);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Field problems the API would reject (400), found before a request is sent. */
export function validateForm(form: PatternForm): FormIssue[] {
  const issues: FormIssue[] = [];
  if (form.title.trim() === '') issues.push({ field: 'title', code: 'required' });
  else if (form.title.length > 160) issues.push({ field: 'title', code: 'too_long' });

  const slug = slugProblem(form.slug);
  if (slug === 'empty') issues.push({ field: 'slug', code: 'required' });
  else if (slug === 'invalid') issues.push({ field: 'slug', code: 'slug_invalid' });

  if (form.summary.length > 400) issues.push({ field: 'summary', code: 'too_long' });
  if (form.categoryId === '') issues.push({ field: 'categoryId', code: 'required' });
  if (form.tagIds.length > 12) issues.push({ field: 'tagIds', code: 'too_many' });

  if (form.designerName.trim() === '') issues.push({ field: 'designerName', code: 'required' });
  if (!validUrl(form.designerUrl)) issues.push({ field: 'designerUrl', code: 'url_invalid' });

  if (form.credits.length > 10) issues.push({ field: 'credits', code: 'too_many' });
  for (const credit of form.credits) {
    if (credit.label.trim() === '') issues.push({ field: 'credits', code: 'credit_label' });
    else if (!validUrl(credit.url)) issues.push({ field: 'credits', code: 'url_invalid' });
  }
  return issues;
}

/** Wire fields (everything except `article`) derived from the form. */
export function formToFields(form: PatternForm): Omit<CreateBody, 'article'> {
  const nullable = (value: string) => (value.trim() === '' ? null : value.trim());
  return {
    slug: form.slug.trim(),
    locale: form.locale,
    title: form.title.trim(),
    summary: form.summary.trim(),
    coverMediaId: form.coverMediaId,
    categoryId: form.categoryId,
    tagIds: [...form.tagIds],
    difficulty: form.difficulty,
    designer: { name: form.designerName.trim(), url: nullable(form.designerUrl) },
    credits: form.credits.map((credit) => ({
      label: credit.label.trim(),
      url: nullable(credit.url),
    })),
    protected: form.protected,
  };
}

export type WireFields = ReturnType<typeof formToFields>;

/** Fields whose value differs between two form states, for a partial `PATCH`. */
export function changedFields(current: WireFields, saved: WireFields | null): Partial<WireFields> {
  if (!saved) return current;
  const out: Partial<WireFields> = {};
  const keys = Object.keys(current) as (keyof WireFields)[];
  for (const key of keys) {
    if (JSON.stringify(current[key]) !== JSON.stringify(saved[key])) {
      (out as Record<string, unknown>)[key] = current[key];
    }
  }
  return out;
}

/** What the user sees of a pattern's lifecycle. */
export interface PatternMeta {
  id: string | null;
  status: PatternStatus;
  scheduledFor: string | null;
  updatedAt: string | null;
  publishedAt: string | null;
}

export function metaFromPattern(pattern: AdminPattern): PatternMeta {
  return {
    id: pattern.id,
    status: pattern.status,
    scheduledFor: pattern.scheduledFor,
    updatedAt: pattern.updatedAt,
    publishedAt: pattern.publishedAt,
  };
}

export const EMPTY_META: PatternMeta = {
  id: null,
  status: 'draft',
  scheduledFor: null,
  updatedAt: null,
  publishedAt: null,
};
