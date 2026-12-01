import { describe, expect, it } from 'vitest';
import { passwordStrength } from './passwordStrength.ts';

describe('passwordStrength', () => {
  it('shows nothing for an empty field', () => {
    expect(passwordStrength('')).toEqual({ score: 0, level: 'none' });
  });

  it('rates short passwords weak and long mixed ones strong', () => {
    expect(passwordStrength('abc').level).toBe('weak');
    expect(passwordStrength('correct-Horse-battery-9').level).toBe('strong');
  });

  it('never goes down when characters are added', () => {
    let previous = 0;
    for (const value of ['a', 'abcdefghij', 'abcdefghij1', 'abcdefghij1234', 'Abcdefghij1234!']) {
      const { score } = passwordStrength(value);
      expect(score).toBeGreaterThanOrEqual(previous);
      previous = score;
    }
  });
});
