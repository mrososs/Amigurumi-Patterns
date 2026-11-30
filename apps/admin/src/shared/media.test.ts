import { describe, expect, it, vi } from 'vitest';

vi.mock('./media-url.ts', () => ({ adminMediaUrl: (url: string) => `same-origin:${url}` }));

const { variantSrcset, variantUrl } = await import('./media.ts');

describe('media variants go through adminMediaUrl', () => {
  const variants = [
    { width: 480, url: 'https://api.example.test/api/v1/media/a' },
    { width: 960, url: 'https://api.example.test/api/v1/media/b' },
  ];

  it('rewrites the url of the chosen variant', () => {
    expect(variantUrl(variants, 500)).toBe('same-origin:https://api.example.test/api/v1/media/b');
    expect(variantUrl([], 100)).toBeNull();
  });

  it('rewrites every url in the srcset', () => {
    expect(variantSrcset(variants)).toBe(
      'same-origin:https://api.example.test/api/v1/media/a 480w, same-origin:https://api.example.test/api/v1/media/b 960w',
    );
  });
});
