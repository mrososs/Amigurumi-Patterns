import type { ApiClientError } from '@amigurumi/api-client';

/** The slice of a Zod issue the forms need. Declared structurally so this file does not depend on `zod`. */
export interface IssueLike {
  path: readonly PropertyKey[];
  code: string;
}
export interface SchemaLike<T> {
  safeParse(
    value: unknown,
  ): { success: true; data: T } | { success: false; error: { issues: readonly IssueLike[] } };
}

/** Field name → message key in the `auth.errors.*` catalogue. */
export type FieldErrors<F extends string> = Partial<Record<F, string>>;

export type Validation<T, F extends string> =
  { ok: true; data: T } | { ok: false; errors: FieldErrors<F> };

function isEmpty(value: unknown): boolean {
  return value === undefined || value === null || value === '' || value === false;
}

/** Message key for one invalid field. The wording comes from the catalogue, never from Zod or the server. */
export function messageKeyFor(field: string, code: string, empty: boolean): string {
  switch (field) {
    case 'email':
      return empty ? 'auth.errors.emailRequired' : 'auth.errors.emailInvalid';
    case 'password':
      if (empty) return 'auth.errors.passwordRequired';
      return code === 'too_big' ? 'auth.errors.passwordLong' : 'auth.errors.passwordShort';
    case 'displayName':
      if (empty) return 'auth.errors.nameRequired';
      return code === 'too_big' ? 'auth.errors.nameLong' : 'auth.errors.nameRequired';
    case 'acceptedTerms':
      return 'auth.errors.termsRequired';
    default:
      return 'auth.errors.generic';
  }
}

/**
 * Validates form values with a contract schema (the same one the API uses) and returns, per field, the message
 * key to show inline. Only the first issue of each field is kept.
 */
export function validateForm<T, F extends string>(
  schema: SchemaLike<T>,
  values: Record<string, unknown>,
  fields: readonly F[],
): Validation<T, F> {
  const result = schema.safeParse(values);
  if (result.success) return { ok: true, data: result.data };
  const errors: FieldErrors<F> = {};
  for (const issue of result.error.issues) {
    const field = fields.find((f) => f === String(issue.path[0]));
    if (field && !errors[field]) {
      errors[field] = messageKeyFor(field, issue.code, isEmpty(values[field]));
    }
  }
  return { ok: false, errors };
}

/** Fields the API flagged in `error.details`, shown with our own wording. */
export function serverFieldErrors<F extends string>(
  error: ApiClientError,
  fields: readonly F[],
): FieldErrors<F> {
  const errors: FieldErrors<F> = {};
  for (const field of fields) {
    if (error.issueFor(field) !== undefined) errors[field] = messageKeyFor(field, 'invalid', false);
  }
  return errors;
}
