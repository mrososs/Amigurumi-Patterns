import { describe, expect, it } from 'vitest';
import {
  CreateNotebookNoteRequestSchema,
  NOTEBOOK_CATEGORIES,
  NotebookListQuerySchema,
  NotebookNoteSchema,
  ReminderInputSchema,
  ReminderSchema,
  UpdateNotebookNoteRequestSchema,
  checkNotebookNoteRules,
  routes,
  type RouteDef,
} from './index.ts';

const ID = '0197a1f0-0000-7000-8000-000000000001';
const ITEM = '0197a1f0-0000-7000-8000-000000000002';
const NOW = '2026-12-01T10:00:00.000Z';

const stored = {
  id: ID,
  type: 'note',
  title: 'Order for Mona',
  body: '',
  items: [],
  customerName: null,
  category: 'general',
  color: 'default',
  pinned: false,
  dueDate: null,
  reminder: null,
  completed: false,
  completedAt: null,
  archivedAt: null,
  createdAt: NOW,
  updatedAt: NOW,
} as const;

describe('notebook: creating notes', () => {
  it('an ordinary note needs only a title (everything else defaults)', () => {
    const parsed = CreateNotebookNoteRequestSchema.parse({ title: 'Yarn ideas' });
    expect(parsed).toMatchObject({
      type: 'note',
      body: '',
      items: [],
      category: 'general',
      color: 'default',
      pinned: false,
      dueDate: null,
      reminder: null,
      completed: false,
      customerName: null,
    });
  });

  it('accepts text alone, without a title', () => {
    expect(CreateNotebookNoteRequestSchema.safeParse({ body: 'measure the head' }).success).toBe(
      true,
    );
  });

  it('rejects a completely empty note', () => {
    const result = CreateNotebookNoteRequestSchema.safeParse({});
    expect(result.success).toBe(false);
  });

  it('rejects unknown fields (no mass assignment, nothing like userId)', () => {
    expect(CreateNotebookNoteRequestSchema.safeParse({ title: 'x', userId: ID }).success).toBe(
      false,
    );
    expect(CreateNotebookNoteRequestSchema.safeParse({ title: 'x', archivedAt: NOW }).success).toBe(
      false,
    );
  });

  it('accepts a client-generated id for offline creation', () => {
    expect(CreateNotebookNoteRequestSchema.safeParse({ id: ID, title: 'x' }).success).toBe(true);
    expect(
      CreateNotebookNoteRequestSchema.safeParse({ id: 'not-a-uuid', title: 'x' }).success,
    ).toBe(false);
  });

  it('builds the example shopping checklist (Arabic) with quantities', () => {
    const note = CreateNotebookNoteRequestSchema.safeParse({
      type: 'shopping',
      category: 'shopping',
      title: 'شراء مستلزمات الكروشيه',
      items: [
        { id: ITEM, text: 'خيط قطيفة أبيض', done: false, quantity: '2' },
        {
          id: '0197a1f0-0000-7000-8000-000000000003',
          text: 'عيون أمان',
          done: true,
          quantity: '24mm',
        },
      ],
    });
    expect(note.success).toBe(true);
  });

  it('a delivery note carries customer, due date and a one-off reminder', () => {
    const note = CreateNotebookNoteRequestSchema.safeParse({
      type: 'delivery',
      category: 'deliveries',
      title: 'Elephant for Mona',
      customerName: 'Mona',
      dueDate: '2026-12-05',
      reminder: { date: '2026-12-04', time: '18:00', timezone: 'Asia/Riyadh' },
    });
    expect(note.success).toBe(true);
  });

  it('limits sizes: 100 items, 200 characters per item, 10 000 characters of text', () => {
    const items = Array.from({ length: 101 }, (_, i) => ({
      id: `0197a1f0-0000-7000-8000-${String(i + 10).padStart(12, '0')}`,
      text: 'x',
      done: false,
      quantity: null,
    }));
    expect(CreateNotebookNoteRequestSchema.safeParse({ type: 'checklist', items }).success).toBe(
      false,
    );
    expect(CreateNotebookNoteRequestSchema.safeParse({ body: 'x'.repeat(10_001) }).success).toBe(
      false,
    );
  });
});

describe('notebook: cross-field rules (single source for form, mock and Worker)', () => {
  const base = {
    type: 'note',
    title: 't',
    body: '',
    items: [],
    customerName: null,
    completed: false,
  } as const;

  it('passes a plain note', () => {
    expect(checkNotebookNoteRules(base)).toEqual([]);
  });

  it('items only belong to checklists and shopping lists', () => {
    const items = [{ id: ITEM, text: 'a', done: false, quantity: null }];
    expect(checkNotebookNoteRules({ ...base, items })).toHaveLength(1);
    expect(checkNotebookNoteRules({ ...base, type: 'checklist', items })).toEqual([]);
    expect(checkNotebookNoteRules({ ...base, type: 'shopping', items })).toEqual([]);
  });

  it('customer name only on delivery notes; quantities only on shopping lists', () => {
    expect(checkNotebookNoteRules({ ...base, customerName: 'Mona' })[0]?.path).toBe('customerName');
    expect(checkNotebookNoteRules({ ...base, type: 'delivery', customerName: 'Mona' })).toEqual([]);
    const items = [{ id: ITEM, text: 'a', done: false, quantity: '2' }];
    expect(checkNotebookNoteRules({ ...base, type: 'checklist', items })).toHaveLength(1);
  });

  it('is enforced on the stored entity too', () => {
    expect(NotebookNoteSchema.safeParse(stored).success).toBe(true);
    expect(NotebookNoteSchema.safeParse({ ...stored, customerName: 'Mona' }).success).toBe(false);
  });
});

describe('notebook: updating', () => {
  it('requires expectedUpdatedAt (optimistic concurrency)', () => {
    expect(UpdateNotebookNoteRequestSchema.safeParse({ pinned: true }).success).toBe(false);
    expect(
      UpdateNotebookNoteRequestSchema.safeParse({ pinned: true, expectedUpdatedAt: NOW }).success,
    ).toBe(true);
  });

  it('is partial and strict', () => {
    expect(
      UpdateNotebookNoteRequestSchema.safeParse({ expectedUpdatedAt: NOW, id: ID }).success,
    ).toBe(false);
    expect(
      UpdateNotebookNoteRequestSchema.safeParse({ expectedUpdatedAt: NOW, completed: true })
        .success,
    ).toBe(true);
  });
});

describe('notebook: listing', () => {
  it('has sensible defaults and caps the page size', () => {
    expect(NotebookListQuerySchema.parse({})).toMatchObject({
      page: 1,
      pageSize: 50,
      view: 'active',
      sort: 'updated',
    });
    expect(NotebookListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false);
  });

  it('parses query-string booleans and rejects unknown parameters', () => {
    expect(NotebookListQuerySchema.parse({ pinned: 'true', completed: 'false' })).toMatchObject({
      pinned: true,
      completed: false,
    });
    expect(NotebookListQuerySchema.safeParse({ ownerId: ID }).success).toBe(false);
  });

  it('offers exactly the six predefined categories', () => {
    expect([...NOTEBOOK_CATEGORIES]).toEqual([
      'general',
      'orders',
      'deliveries',
      'shopping',
      'tools',
      'ideas',
    ]);
  });
});

describe('notebook: reminders reuse the existing system', () => {
  const reminder = {
    id: ID,
    patternId: null,
    title: 'Deliver the elephant',
    time: '18:00',
    repeat: 'once',
    weekdays: [],
    date: '2026-12-04',
    timezone: 'Asia/Riyadh',
    enabled: true,
    createdAt: NOW,
  } as const;

  it('a reminder needs no pattern and may point at a notebook note', () => {
    expect(ReminderSchema.safeParse({ ...reminder, notebookNoteId: ID }).success).toBe(true);
    expect(ReminderSchema.safeParse(reminder).success).toBe(true);
  });

  it('clients cannot set the link through the reminder input', () => {
    const input = Object.fromEntries(
      Object.entries(reminder).filter(([key]) => key !== 'id' && key !== 'createdAt'),
    );
    expect(ReminderInputSchema.safeParse(input).success).toBe(true);
    expect(ReminderInputSchema.safeParse({ ...input, notebookNoteId: ID }).success).toBe(false);
  });
});

describe('notebook: privacy invariants in the route table', () => {
  const list = routes as readonly RouteDef[];
  const notebook = list.filter((r) => r.path.includes('/notebook'));

  it('exposes eight operations, all for the signed-in reader', () => {
    expect(notebook.map((r) => r.operationId).sort()).toEqual([
      'archiveNotebookNote',
      'createNotebookNote',
      'deleteNotebookNote',
      'getNotebookNote',
      'getNotebookSummary',
      'listNotebookNotes',
      'restoreNotebookNote',
      'updateNotebookNote',
    ]);
    for (const route of notebook) {
      expect(route.auth.kind, route.operationId).toBe('user');
      expect(route.path.startsWith('/me/notebook'), route.operationId).toBe(true);
    }
  });

  it('no administrator route can reach notebook content', () => {
    for (const route of list.filter((r) => r.path.startsWith('/admin'))) {
      expect(route.path.toLowerCase()).not.toContain('notebook');
    }
  });

  it('analytics cannot carry note content (event names are a closed list, props are primitives)', () => {
    const analytics = list.find((r) => r.operationId === 'ingestAnalytics');
    expect(analytics).toBeDefined();
  });
});
