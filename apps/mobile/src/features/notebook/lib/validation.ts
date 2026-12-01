import { checkNotebookNoteRules, CreateNotebookNoteRequestSchema } from '@amigurumi/contracts';
import { NOTEBOOK_LIMITS, isListType, type NoteFields } from './model.ts';

/** A translated message: catalogue key plus its parameters. Keyed by the field `path` of the contract. */
export interface NoteIssue {
  key: string;
  params?: Record<string, number>;
}
export type NoteErrors = Record<string, NoteIssue>;

/**
 * What is sent: titles and names trimmed, blank list rows dropped, blank optional text turned into `null`, and fields
 * that do not belong to the type removed, so the reader is never blocked by an empty row they did not notice.
 */
export function cleanFields(fields: NoteFields): NoteFields {
  const list = isListType(fields.type);
  const customer = fields.type === 'delivery' ? (fields.customerName?.trim() ?? '') : '';
  return {
    ...fields,
    title: fields.title.trim(),
    body: fields.body.trim(),
    items: list
      ? fields.items
          .map((item) => ({
            ...item,
            text: item.text.trim(),
            quantity:
              fields.type === 'shopping' && item.quantity?.trim() ? item.quantity.trim() : null,
          }))
          .filter((item) => item.text !== '')
      : [],
    customerName: customer === '' ? null : customer,
  };
}

function issueFor(path: string, code: string): NoteIssue {
  const tooBig = code === 'too_big';
  if (path === 'title') {
    return tooBig
      ? { key: 'notebook.errors.titleTooLong', params: { max: NOTEBOOK_LIMITS.title } }
      : { key: 'notebook.errors.title' };
  }
  if (path === 'body') {
    return { key: 'notebook.errors.bodyTooLong', params: { max: NOTEBOOK_LIMITS.body } };
  }
  if (path === 'customerName') {
    return {
      key: 'notebook.errors.customerTooLong',
      params: { max: NOTEBOOK_LIMITS.customerName },
    };
  }
  if (path === 'items' && tooBig) {
    return { key: 'notebook.errors.tooManyItems', params: { max: NOTEBOOK_LIMITS.items } };
  }
  if (path.startsWith('items.') && path.endsWith('.text')) {
    return { key: 'notebook.errors.itemTooLong', params: { max: NOTEBOOK_LIMITS.itemText } };
  }
  if (path.startsWith('items.') && path.endsWith('.quantity')) {
    return { key: 'notebook.errors.quantityTooLong', params: { max: NOTEBOOK_LIMITS.quantity } };
  }
  if (path === 'items') return { key: 'notebook.errors.items' };
  if (path === 'reminder' || path.startsWith('reminder.')) {
    return { key: 'notebook.errors.reminderIncomplete' };
  }
  return { key: 'notebook.errors.generic' };
}

/**
 * Validates a note with the shared contract: the create schema (shape and limits) and `checkNotebookNoteRules`
 * (cross-field rules), the same code the server runs. Returns translated-message keys by field `path`.
 * An empty object means the note can be sent.
 */
export function validateNote(fields: NoteFields): NoteErrors {
  const errors: NoteErrors = {};
  const reminder = fields.reminder;
  if (reminder && (reminder.date === '' || reminder.time === '')) {
    errors.reminder = { key: 'notebook.errors.reminderIncomplete' };
  }

  const parsed = CreateNotebookNoteRequestSchema.safeParse(fields);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) {
      const path = issue.path.join('.');
      errors[path] ??= issueFor(path, issue.code);
    }
  }
  for (const issue of checkNotebookNoteRules(fields)) {
    errors[issue.path] ??= issueFor(issue.path, 'custom');
  }
  return errors;
}

/** Field errors for a `400 validation_failed` answer: translated by `details[].path`, never the server's English text. */
export function errorsFromServer(details: readonly { path: string }[]): NoteErrors {
  const errors: NoteErrors = {};
  for (const detail of details) errors[detail.path] ??= issueFor(detail.path, 'custom');
  return errors;
}
