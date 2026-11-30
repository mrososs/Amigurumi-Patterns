import { describe, expect, it } from 'vitest';
import { messages, flattenKeys } from '@amigurumi/localization';
import type { MessageTree } from '@amigurumi/localization';
import {
  LoginRequestSchema,
  RegisterRequestSchema,
  ResetPasswordRequestSchema,
} from '@amigurumi/contracts';
import { validateForm } from './formErrors.ts';

function text(locale: 'ar' | 'en', key: string): string {
  const value = key
    .split('.')
    .reduce<string | MessageTree | undefined>(
      (node, part) => (typeof node === 'object' ? node[part] : undefined),
      messages[locale],
    );
  if (typeof value !== 'string') throw new Error(`no message ${key}`);
  return value;
}

describe('product rule: passwords have at least 10 characters, everywhere', () => {
  const tenChars = 'abcdefghij';
  const nineChars = 'abcdefghi';

  it('sign-up and reset enforce 10 on the device', () => {
    const base = {
      displayName: 'Mariam',
      email: 'mariam@example.com',
      locale: 'en',
      acceptedTerms: true,
    };
    const fields = ['displayName', 'email', 'password', 'acceptedTerms'] as const;
    expect(validateForm(RegisterRequestSchema, { ...base, password: nineChars }, fields).ok).toBe(
      false,
    );
    expect(validateForm(RegisterRequestSchema, { ...base, password: tenChars }, fields).ok).toBe(
      true,
    );

    const token = 'a-reset-token-from-the-email-0001';
    expect(
      validateForm(ResetPasswordRequestSchema, { token, password: nineChars }, [
        'password',
      ] as const).ok,
    ).toBe(false);
    expect(
      validateForm(ResetPasswordRequestSchema, { token, password: tenChars }, ['password'] as const)
        .ok,
    ).toBe(true);
  });

  it('sign-in does not apply the rule (existing accounts must be able to try their password)', () => {
    expect(
      validateForm(LoginRequestSchema, { email: 'a@example.com', password: 'x' }, [
        'email',
        'password',
      ] as const).ok,
    ).toBe(true);
  });

  it('every hint and error in both languages says 10, never 8', () => {
    const keys = [
      'auth.fields.passwordPlaceholder',
      'auth.reset.subtitle',
      'auth.errors.passwordShort',
    ];
    for (const key of keys) {
      expect(text('en', key), key).toMatch(/\b10\b/);
      expect(text('ar', key), key).toMatch(/١٠|10/);
    }
    for (const locale of ['en', 'ar'] as const) {
      for (const key of flattenKeys(messages[locale])) {
        if (!key.startsWith('auth.') && !key.startsWith('profile.')) continue;
        const value = text(locale, key);
        if (/password|كلمة المرور/i.test(value)) {
          expect(value, `${locale}:${key}`).not.toMatch(
            /(at least|على الأقل)\s*(8|٨)\b|\b(8|٨)\s*(characters|أحرف)/i,
          );
        }
      }
    }
  });
});

describe('product rule: every pattern is free (no Free / Paid wording anywhere)', () => {
  // 'free' as an ordinary adjective ("keeps this space free") is fine; offers, labels and plans are not.
  const forbidden =
    /^free$|\bfree (pattern|patterns|account|download|to read|of charge|plan|tier|trial)|\b(paid|premium|price)\b|\bsubscri|\bpurchase|\bpayment|مجاني|مجانا|مجاناً|مدفوع|اشتراك|سعر|شراء/i;

  it('no message in the catalogue talks about free, paid, subscriptions or payments', () => {
    const offenders: string[] = [];
    for (const locale of ['en', 'ar'] as const) {
      for (const key of flattenKeys(messages[locale])) {
        const value = text(locale, key);
        if (forbidden.test(value)) offenders.push(`${locale}:${key} = ${value}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});
