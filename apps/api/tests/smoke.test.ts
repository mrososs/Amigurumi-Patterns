import { describe, expect, it } from 'vitest';
import { call, rawCall, seed } from './helpers.ts';

describe('smoke', () => {
  it('serves /health and /ready without exposing configuration', async () => {
    const health = await rawCall('/health');
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: 'ready'.replace('ready', 'ok') });

    const ready = await rawCall('/ready');
    expect(ready.status).toBe(200);
    expect(await ready.json()).toEqual({ status: 'ready', checks: { database: 'ok' } });
  });

  it('lists seeded published patterns only', async () => {
    await seed();
    const res = await call<{ items: { slug: string }[]; total: number }>('/patterns');
    expect(res.status).toBe(200);
    expect(res.body.items.map((p) => p.slug).sort()).toEqual(['arnab-nayem', 'sleepy-bunny']);
  });
});
