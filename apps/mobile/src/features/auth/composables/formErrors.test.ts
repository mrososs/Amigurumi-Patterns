import { describe, expect, it } from 'vitest';
import { ApiClientError } from '@amigurumi/api-client';
import { LoginRequestSchema, RegisterRequestSchema } from '@amigurumi/contracts';
import { serverFieldErrors, validateForm } from './formErrors.ts';

const registerFields = ['displayName', 'email', 'password', 'acceptedTerms'] as const;
const valid = {
  displayName: 'Mariam',
  email: 'mariam@example.com',
  password: 'a-long-enough-password',
  locale: 'ar',
  acceptedTerms: true,
};

describe('form validation with the contract schemas', () => {
  it('accepts a valid sign-up', () => {
    const result = validateForm(RegisterRequestSchema, valid, registerFields);
    expect(result.ok).toBe(true);
  });

  it('flags each invalid field with its own message key', () => {
    const result = validateForm(
      RegisterRequestSchema,
      { ...valid, displayName: '', email: 'not-an-email', password: 'short', acceptedTerms: false },
      registerFields,
    );
    expect(result).toEqual({
      ok: false,
      errors: {
        displayName: 'auth.errors.nameRequired',
        email: 'auth.errors.emailInvalid',
        password: 'auth.errors.passwordShort',
        acceptedTerms: 'auth.errors.termsRequired',
      },
    });
  });

  it('tells an empty field from an invalid one', () => {
    const result = validateForm(
      RegisterRequestSchema,
      { ...valid, email: '', password: '' },
      registerFields,
    );
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.errors.email).toBe('auth.errors.emailRequired');
      expect(result.errors.password).toBe('auth.errors.passwordRequired');
    }
  });

  it('enforces the 10 character password rule of the contract, but only requires something when signing in', () => {
    const tooShort = validateForm(
      RegisterRequestSchema,
      { ...valid, password: '123456789' },
      registerFields,
    );
    expect(tooShort.ok).toBe(false);

    const login = validateForm(LoginRequestSchema, { email: 'mariam@example.com', password: 'x' }, [
      'email',
      'password',
    ] as const);
    expect(login.ok).toBe(true);
  });

  it('turns fields flagged by the API into localised messages (never server text)', () => {
    const error = new ApiClientError({
      code: 'validation_failed',
      status: 400,
      details: [{ path: 'email', message: 'Invalid email address' }],
    });
    expect(serverFieldErrors(error, registerFields)).toEqual({ email: 'auth.errors.emailInvalid' });
  });
});
