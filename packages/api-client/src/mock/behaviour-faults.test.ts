import { describe, expect, it } from 'vitest';
import { ApiClientError } from '../errors.ts';
import { createMockTransport } from './index.ts';
import { MockFaults } from './faults.ts';
import { createKit, expectApiError, idOf, signInDemo } from './testkit.ts';

const ELLIE = idOf('ellie-elephant', 'ar');

describe('dev fault toggles and isolation', () => {
  it('MockFaults.failNext produces an error once, then the call works again', async () => {
    const kit = createKit();
    MockFaults.failNext('getPattern', 'unavailable');
    await expectApiError(
      kit.client.call('getPattern', { params: { id: ELLIE } }),
      'unavailable',
      503,
    );
    expect((await kit.client.call('getPattern', { params: { id: ELLIE } })).id).toBe(ELLIE);
  });

  it('can simulate a dropped connection and be cleared', async () => {
    const kit = createKit();
    MockFaults.failNext('listTags', 'network', 2);
    await expect(kit.client.call('listTags')).rejects.toBeInstanceOf(ApiClientError);
    MockFaults.clear();
    expect((await kit.client.call('listTags')).items.length).toBeGreaterThan(0);
  });

  it('keeps state per transport', async () => {
    const a = createKit();
    const b = createKit();
    await signInDemo(a);
    await a.client.call('addFavorite', { params: { patternId: idOf('lamb-basket', 'en') } });
    await signInDemo(b);
    const list = await b.client.call('listFavorites', { query: { pageSize: 50 } });
    expect(list.items.some((i) => i.favorite.patternId === idOf('lamb-basket', 'en'))).toBe(false);
  });

  it('createMockTransport simulates latency', async () => {
    const transport = createMockTransport({ latency: 40 });
    const started = Date.now();
    const res = await transport({
      operationId: 'getConfig',
      method: 'get',
      path: '/config',
      params: {},
      query: {},
      body: undefined,
      accessToken: null,
      kind: 'public',
    });
    expect(res.status).toBe(200);
    expect(Date.now() - started).toBeGreaterThanOrEqual(35);
  });

  it('never touches browser storage', () => {
    const forbidden = ['localStorage', 'sessionStorage', 'indexedDB'];
    const calls: string[] = [];
    for (const name of forbidden) {
      Object.defineProperty(globalThis, name, {
        configurable: true,
        get: () => {
          calls.push(name);
          return undefined;
        },
      });
    }
    try {
      const kit = createKit();
      void kit.client.call('getConfig');
    } finally {
      for (const name of forbidden) Reflect.deleteProperty(globalThis, name);
    }
    expect(calls).toEqual([]);
  });
});
