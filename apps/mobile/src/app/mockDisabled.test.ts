import { describe, expect, it } from 'vitest';
import { createMockTransport } from './mockDisabled.ts';

describe('release build without a mock API', () => {
  it('fails loudly instead of serving invented content', () => {
    expect(() => createMockTransport()).toThrow(/mock API is not part of this build/);
  });
});
