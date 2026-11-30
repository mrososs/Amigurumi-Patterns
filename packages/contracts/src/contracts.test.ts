import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parse } from 'yaml';
import { describe, expect, it } from 'vitest';
import { article, paragraph } from '@amigurumi/article-schema';
import {
  AnalyticsEventSchema,
  ApiErrorSchema,
  ERROR_STATUS,
  ErrorCodeSchema,
  ReminderInputSchema,
  UpdatePatternRequestSchema,
  parseClientEnv,
  routes,
  schemaRegistry,
  StickyNoteSchema,
  type RouteDef,
} from './index.ts';

const ID = '0197a1f0-0000-7000-8000-000000000001';
const NOW = '2026-11-30T12:00:00.000Z';

describe('route table', () => {
  const list = routes as readonly RouteDef[];

  it('has unique operation ids and unique method+path pairs', () => {
    expect(new Set(list.map((r) => r.operationId)).size).toBe(list.length);
    expect(new Set(list.map((r) => `${r.method} ${r.path}`)).size).toBe(list.length);
  });

  it('declares a params schema for every path template variable', () => {
    for (const route of list) {
      const vars = [...route.path.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
      expect(Object.keys(route.params?.shape ?? {}).sort(), route.operationId).toEqual(
        [...vars].sort(),
      );
    }
  });

  it('registers every body and response schema as a named component', () => {
    for (const route of list) {
      if (route.body)
        expect(schemaRegistry.has(route.body), `${route.operationId} body`).toBe(true);
      for (const [status, schema] of Object.entries(route.responses)) {
        if (schema) {
          expect(schemaRegistry.has(schema), `${route.operationId} ${status}`).toBe(true);
        }
      }
    }
  });

  it('only exposes private reader content on /me routes (never under /admin)', () => {
    const adminPaths = list.filter((r) => r.path.startsWith('/admin')).map((r) => r.path);
    for (const p of adminPaths) {
      expect(p).not.toMatch(/notes|highlights|progress|favorites|reminders/);
    }
  });
});

describe('openapi.yaml', () => {
  const doc = parse(
    readFileSync(resolve(import.meta.dirname, '../../../docs/integration/openapi.yaml'), 'utf8'),
  ) as {
    paths: Record<string, Record<string, { operationId: string }>>;
    components: { schemas: Record<string, unknown> };
  };

  it('resolves every $ref to a component schema', () => {
    const missing = new Set<string>();
    const walk = (node: unknown) => {
      if (Array.isArray(node)) {
        node.forEach(walk);
        return;
      }
      if (typeof node !== 'object' || node === null) return;
      for (const [key, value] of Object.entries(node)) {
        if (key === '$ref' && typeof value === 'string') {
          const name = value.replace('#/components/schemas/', '');
          if (!(name in doc.components.schemas)) missing.add(name);
        } else walk(value);
      }
    };
    walk(doc);
    expect([...missing]).toEqual([]);
  });

  it('documents every route', () => {
    const documented = Object.values(doc.paths).flatMap((ops) =>
      Object.values(ops).map((op) => op.operationId),
    );
    expect(documented.sort()).toEqual(routes.map((r) => r.operationId).sort());
  });
});

describe('error contract', () => {
  it('maps every error code to an HTTP status', () => {
    for (const code of ErrorCodeSchema.options)
      expect(ERROR_STATUS[code]).toBeGreaterThanOrEqual(400);
  });

  it('accepts the documented error shape and rejects extras', () => {
    const ok = {
      error: {
        code: 'validation_failed',
        message: 'Invalid',
        requestId: 'req_1',
        details: [{ path: 'title', message: 'Required' }],
      },
    };
    expect(ApiErrorSchema.safeParse(ok).success).toBe(true);
    expect(ApiErrorSchema.safeParse({ ...ok, stack: 'x' }).success).toBe(false);
  });
});

describe('request validation', () => {
  it('requires expectedRevision on pattern updates', () => {
    expect(UpdatePatternRequestSchema.safeParse({ title: 'x' }).success).toBe(false);
    expect(UpdatePatternRequestSchema.safeParse({ title: 'x', expectedRevision: 3 }).success).toBe(
      true,
    );
  });

  it('rejects unknown fields on pattern updates (no mass assignment)', () => {
    expect(
      UpdatePatternRequestSchema.safeParse({ expectedRevision: 1, status: 'published' }).success,
    ).toBe(false);
  });

  it('validates the article inside an update', () => {
    const bad = { expectedRevision: 1, article: { schemaVersion: 1, revision: 2, content: {} } };
    expect(UpdatePatternRequestSchema.safeParse(bad).success).toBe(false);
    const good = { expectedRevision: 1, article: article([paragraph('p1', 'Hello')], 2) };
    expect(UpdatePatternRequestSchema.safeParse(good).success).toBe(true);
  });

  it('requires weekdays for weekly reminders and a date for one-off reminders', () => {
    const base = {
      patternId: null,
      title: 'Crochet time',
      time: '20:30',
      weekdays: [],
      date: null,
      timezone: 'Asia/Riyadh',
      enabled: true,
    };
    expect(ReminderInputSchema.safeParse({ ...base, repeat: 'daily' }).success).toBe(true);
    expect(ReminderInputSchema.safeParse({ ...base, repeat: 'weekly' }).success).toBe(false);
    expect(ReminderInputSchema.safeParse({ ...base, repeat: 'once' }).success).toBe(false);
    expect(
      ReminderInputSchema.safeParse({ ...base, repeat: 'once', date: '2026-12-01' }).success,
    ).toBe(true);
  });

  it('keeps sticky note text bounded', () => {
    const note = {
      id: ID,
      patternId: ID,
      anchor: {
        blockId: 'b_abcdefgh',
        start: 0,
        end: 3,
        quote: 'abc',
        prefix: '',
        suffix: '',
        articleRevision: 1,
      },
      body: 'x'.repeat(2001),
      color: 'yellow',
      createdAt: NOW,
      updatedAt: NOW,
    };
    expect(StickyNoteSchema.safeParse(note).success).toBe(false);
    expect(StickyNoteSchema.safeParse({ ...note, body: 'ok' }).success).toBe(true);
  });
});

describe('analytics events', () => {
  const event = {
    name: 'pattern_open',
    occurredAt: NOW,
    anonymousId: ID,
    sessionId: ID,
    locale: 'ar',
  };

  it('accepts flat primitive properties', () => {
    expect(
      AnalyticsEventSchema.safeParse({ ...event, props: { source: 'home', position: 2 } }).success,
    ).toBe(true);
  });

  it('rejects nested or oversized properties (no free-text payloads)', () => {
    expect(
      AnalyticsEventSchema.safeParse({ ...event, props: { note: { text: 'private' } } }).success,
    ).toBe(false);
    expect(
      AnalyticsEventSchema.safeParse({ ...event, props: { query: 'x'.repeat(65) } }).success,
    ).toBe(false);
  });

  it('rejects unknown event names', () => {
    expect(AnalyticsEventSchema.safeParse({ ...event, name: 'note_created' }).success).toBe(false);
  });
});

describe('client environment', () => {
  it('defaults to mock mode with no backend', () => {
    expect(parseClientEnv({})).toEqual({ apiMode: 'mock' });
  });

  it('requires a base url outside mock mode', () => {
    expect(() => parseClientEnv({ VITE_API_MODE: 'local' })).toThrow();
    expect(
      parseClientEnv({ VITE_API_MODE: 'local', VITE_API_BASE_URL: 'http://localhost:8787' }),
    ).toEqual({ apiMode: 'local', apiBaseUrl: 'http://localhost:8787' });
  });

  it('rejects unknown modes', () => {
    expect(() => parseClientEnv({ VITE_API_MODE: 'production' })).toThrow();
  });
});
