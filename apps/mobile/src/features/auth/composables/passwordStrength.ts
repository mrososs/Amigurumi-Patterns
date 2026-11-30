export type StrengthLevel = 'none' | 'weak' | 'fair' | 'good' | 'strong';

export interface PasswordStrength {
  /** 0–4: the number of bars to fill. */
  score: 0 | 1 | 2 | 3 | 4;
  level: StrengthLevel;
}

/**
 * Light client-side hint for the strength meter (the API only enforces the 10–128 character rule):
 * length, then a mix of letters and digits, then case or symbols.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length === 0) return { score: 0, level: 'none' };
  let score = 0;
  if (password.length >= 10) score += 1;
  if (password.length >= 14) score += 1;
  if (/[a-z؀-ۿ]/i.test(password) && /\d/.test(password)) score += 1;
  if ((/[a-z]/.test(password) && /[A-Z]/.test(password)) || /[^\p{L}\p{N}]/u.test(password)) {
    score += 1;
  }
  const bars = Math.min(4, Math.max(score, 1)) as 1 | 2 | 3 | 4;
  const level: StrengthLevel =
    bars === 1 ? 'weak' : bars === 2 ? 'fair' : bars === 3 ? 'good' : 'strong';
  return { score: bars, level };
}
