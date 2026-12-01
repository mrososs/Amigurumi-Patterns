import { describe, expect, it } from 'vitest';
import { cleanFields, errorsFromServer, validateNote } from './validation.ts';
import { createDraftStore } from './drafts.ts';
import { NOTEBOOK_LIMITS, emptyFields, newItem, type NoteFields } from './model.ts';

const withTitle = (type: NoteFields['type'], title = 'Hello'): NoteFields => ({
  ...emptyFields(type),
  title,
});

describe('validateNote: contract rules, by field path', () => {
  it('accepts a note with only a title, only text, or only an item', () => {
    expect(validateNote(withTitle('note'))).toEqual({});
    expect(validateNote({ ...emptyFields('note'), body: 'Just text' })).toEqual({});
    expect(validateNote({ ...emptyFields('checklist'), items: [{ ...newItem('Yarn') }] })).toEqual(
      {},
    );
  });

  it('rejects an empty note on the title path', () => {
    const errors = validateNote(emptyFields('note'));
    expect(errors.title?.key).toBe('notebook.errors.title');
  });

  it('rejects a title over 120 characters with its limit', () => {
    const errors = validateNote(withTitle('note', 'x'.repeat(NOTEBOOK_LIMITS.title + 1)));
    expect(errors.title).toEqual({
      key: 'notebook.errors.titleTooLong',
      params: { max: NOTEBOOK_LIMITS.title },
    });
  });

  it('rejects an item over 200 characters on items.<n>.text', () => {
    const long = { ...newItem('x'.repeat(NOTEBOOK_LIMITS.itemText + 1)) };
    const errors = validateNote({ ...emptyFields('checklist'), items: [newItem('ok'), long] });
    expect(errors['items.1.text']?.key).toBe('notebook.errors.itemTooLong');
    expect(errors['items.0.text']).toBeUndefined();
  });

  it('rejects a long quantity on items.<n>.quantity and a long customer name on customerName', () => {
    const shopping = {
      ...emptyFields('shopping'),
      items: [{ ...newItem('Yarn'), quantity: 'q'.repeat(NOTEBOOK_LIMITS.quantity + 1) }],
    };
    expect(validateNote(shopping)['items.0.quantity']?.key).toBe('notebook.errors.quantityTooLong');
    const delivery = {
      ...withTitle('delivery'),
      customerName: 'c'.repeat(NOTEBOOK_LIMITS.customerName + 1),
    };
    expect(validateNote(delivery).customerName?.key).toBe('notebook.errors.customerTooLong');
  });

  it('applies checkNotebookNoteRules: items only on lists, customer only on deliveries, quantity only on shopping', () => {
    const itemsOnNote = { ...withTitle('note'), items: [newItem('x')] };
    expect(validateNote(itemsOnNote).items?.key).toBe('notebook.errors.items');
    const customerOnNote = { ...withTitle('note'), customerName: 'Sara' };
    expect(validateNote(customerOnNote).customerName).toBeDefined();
    const quantityOnChecklist = {
      ...emptyFields('checklist'),
      items: [{ ...newItem('x'), quantity: '2' }],
    };
    expect(validateNote(quantityOnChecklist).items).toBeDefined();
  });

  it('applies the item cap of 100', () => {
    const items = Array.from({ length: 101 }, (_, i) => newItem(`Item ${i}`));
    expect(validateNote({ ...emptyFields('checklist'), items }).items?.key).toBe(
      'notebook.errors.tooManyItems',
    );
  });

  it('asks for both a date and a time when a reminder is half filled in', () => {
    const half = {
      ...withTitle('note'),
      reminder: { date: '', time: '09:00', timezone: 'Asia/Riyadh' },
    };
    expect(validateNote(half).reminder?.key).toBe('notebook.errors.reminderIncomplete');
    const complete = {
      ...withTitle('note'),
      reminder: { date: '2026-12-05', time: '09:00', timezone: 'Asia/Riyadh' },
    };
    expect(validateNote(complete)).toEqual({});
  });
});

describe('cleanFields', () => {
  it('trims text, drops blank rows, turns blank optional text into null and removes what the type does not use', () => {
    const cleaned = cleanFields({
      ...emptyFields('shopping'),
      title: '  Yarn  ',
      body: ' ',
      customerName: 'Ignored',
      items: [
        { ...newItem('  Cotton '), quantity: ' 3 skeins ' },
        newItem('   '),
        { ...newItem('Eyes'), quantity: '  ' },
      ],
    });
    expect(cleaned.title).toBe('Yarn');
    expect(cleaned.body).toBe('');
    expect(cleaned.customerName).toBeNull();
    expect(cleaned.items.map((i) => [i.text, i.quantity])).toEqual([
      ['Cotton', '3 skeins'],
      ['Eyes', null],
    ]);

    const note = cleanFields({ ...emptyFields('note'), title: 'x', items: [newItem('gone')] });
    expect(note.items).toEqual([]);
    expect(cleanFields({ ...withTitle('delivery'), customerName: '  ' }).customerName).toBeNull();
    expect(cleanFields({ ...withTitle('delivery'), customerName: ' Sara ' }).customerName).toBe(
      'Sara',
    );
  });
});

describe('errorsFromServer', () => {
  it('translates a 400 by details[].path, never showing the server text', () => {
    const errors = errorsFromServer([
      { path: 'title' },
      { path: 'items' },
      { path: 'customerName' },
    ]);
    expect(errors.title?.key).toBe('notebook.errors.title');
    expect(errors.items?.key).toBe('notebook.errors.items');
    expect(errors.customerName?.key).toBe('notebook.errors.customerTooLong');
    expect(errorsFromServer([{ path: 'something.else' }])['something.else']?.key).toBe(
      'notebook.errors.generic',
    );
  });
});

describe('draft store (memory, per reader)', () => {
  it('keys drafts by reader and scope, and returns copies', () => {
    let user: string | null = 'user-a';
    const drafts = createDraftStore(
      () => user,
      () => 1234,
    );
    const fields = withTitle('note', 'Unsaved');
    drafts.save('new:note', fields);
    expect(drafts.load('new:note')).toEqual({ fields, savedAt: 1234 });
    expect(drafts.load('new:checklist')).toBeNull();

    user = 'user-b';
    expect(drafts.load('new:note')).toBeNull();
    drafts.save('new:note', withTitle('note', 'B draft'));
    user = 'user-a';
    expect(drafts.load('new:note')?.fields.title).toBe('Unsaved');

    drafts.discard('new:note');
    expect(drafts.load('new:note')).toBeNull();
  });

  it('keeps nothing without a signed-in reader, and clear() forgets every account', () => {
    let user: string | null = null;
    const drafts = createDraftStore(() => user);
    drafts.save('new:note', withTitle('note'));
    expect(drafts.size).toBe(0);
    user = 'user-a';
    drafts.save('new:note', withTitle('note'));
    drafts.save('edit:1', withTitle('note'));
    expect(drafts.size).toBe(2);
    drafts.clear();
    expect(drafts.size).toBe(0);
    expect(drafts.load('new:note')).toBeNull();
  });
});
