import { ChangePasswordRequestSchema, UpdateSettingsRequestSchema } from '@amigurumi/contracts';
/** What the prototype-status panel lists. Keys map to `adminMisc.settings.prototype.items.*`. */
export const PROTOTYPE_ITEMS = ['data', 'upload', 'analytics', 'ads', 'push', 'auth'] as const;
export type PrototypeItem = (typeof PROTOTYPE_ITEMS)[number];

/**
 * Whether an item is simulated for the given API mode. Ad delivery and push delivery stay
 * simulated even against a real API until their providers exist; analytics are real (the API says when they are not).
 */
export function isSimulated(item: PrototypeItem, apiMode: 'mock' | 'local' | 'staging'): boolean {
  if (apiMode === 'mock') return true;
  return item === 'ads' || item === 'push';
}

// ── change password ─────────────────────────────────────────────────

export interface PasswordForm {
  current: string;
  next: string;
  confirm: string;
}
export type PasswordField = keyof PasswordForm;
export type PasswordIssue = 'currentRequired' | 'tooShort' | 'tooLong' | 'same' | 'mismatch';
export type PasswordStrength = 'empty' | 'weak' | 'fair' | 'strong';

/**
 * A simple, honest hint (not a guarantee): under 10 characters is refused by the API, 10 to 13 is acceptable,
 * and 14 or more, or 12 with three kinds of characters, reads as strong.
 */
export function passwordStrength(password: string): PasswordStrength {
  const length = Array.from(password).length;
  if (length === 0) return 'empty';
  if (length < 10) return 'weak';
  const kinds = [/\p{Ll}/u, /\p{Lu}/u, /\p{N}/u, /[^\p{L}\p{N}]/u].filter((re) =>
    re.test(password),
  ).length;
  return length >= 14 || (length >= 12 && kinds >= 3) ? 'strong' : 'fair';
}

/** Checks the form with the contract schema, plus the confirmation field the API does not know about. */
export function validatePasswordChange(
  form: PasswordForm,
): Partial<Record<PasswordField, PasswordIssue>> {
  const errors: Partial<Record<PasswordField, PasswordIssue>> = {};
  const parsed = ChangePasswordRequestSchema.safeParse({
    currentPassword: form.current,
    newPassword: form.next,
  });
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const field = issue.path[0];
      if (field === 'currentPassword') errors.current ??= 'currentRequired';
      if (field === 'newPassword') {
        errors.next ??=
          issue.code === 'too_small' ? 'tooShort' : issue.code === 'too_big' ? 'tooLong' : 'same';
      }
    }
  }
  if (!errors.next && form.confirm !== form.next) errors.confirm = 'mismatch';
  return errors;
}

// ── application settings ────────────────────────────────────────────

/** True for a semantic version `major.minor.patch`, using the contract's own rule. */
export function isValidMinVersion(value: string): boolean {
  return UpdateSettingsRequestSchema.safeParse({ minSupportedAppVersion: value.trim() }).success;
}
