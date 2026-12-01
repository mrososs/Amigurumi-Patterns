import { describe, expect, it } from 'vitest';
import { adminMediaUrl } from './media-url.ts';

const ID = '0197a1f0-0000-7000-8000-000000000001';

describe('adminMediaUrl', () => {
  it('moves API media urls onto the dashboard-facing origin', () => {
    const url = `https://amigurumi-api-staging.example.workers.dev/api/v1/media/${ID}?v=2`;
    expect(adminMediaUrl(url, 'http://localhost:4200')).toBe(
      `http://localhost:4200/api/v1/media/${ID}?v=2`,
    );
  });

  it('leaves non-API urls alone (mock photos, external links)', () => {
    expect(adminMediaUrl('http://localhost:4200/photos/a.jpg', 'http://localhost:4200')).toBe(
      'http://localhost:4200/photos/a.jpg',
    );
    expect(adminMediaUrl('https://cdn.example.test/x.webp', 'http://localhost:4200')).toBe(
      'https://cdn.example.test/x.webp',
    );
  });

  it('returns the input when there is no base or the url is invalid', () => {
    expect(adminMediaUrl('/api/v1/media/x', undefined)).toBe('/api/v1/media/x');
    expect(adminMediaUrl('not a url', 'http://localhost:4200')).toBe('not a url');
  });
});
