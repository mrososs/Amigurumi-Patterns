import { describe, expect, it } from 'vitest';
import { safeRedirect } from './useCompleteSignIn.ts';

describe('safeRedirect', () => {
  it('keeps in-app paths together with their query', () => {
    expect(safeRedirect('/tabs/library')).toBe('/tabs/library');
    expect(safeRedirect('/pattern/abc?block=3')).toBe('/pattern/abc?block=3');
  });

  it('ignores anything that could leave the app or loop into the sign-in screens', () => {
    for (const value of [
      'https://evil.example/phish',
      '//evil.example',
      '/\\evil.example',
      'javascript:alert(1)',
      '/auth/login',
      '/splash',
      '',
      undefined,
      null,
      42,
    ]) {
      expect(safeRedirect(value), String(value)).toBeNull();
    }
  });

  it('uses the first value when the query repeats', () => {
    expect(safeRedirect(['/notifications', '/x'])).toBe('/notifications');
  });
});
