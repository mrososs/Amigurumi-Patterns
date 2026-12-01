// Direct, typed calls to the real API for the My Notebook acceptance test (Node fetch). Responses are validated with the
// contract schemas, so a Worker that drifts from the contract fails with a precise message. Statuses are returned
// as numbers for the privacy checks (another reader's note must be 404, never 403 or 200).
import type { z } from 'zod';
import {
  NotebookNotePageSchema,
  NotebookNoteSchema,
  NotebookSummarySchema,
  type NotebookNote,
} from '@amigurumi/contracts';
import { API_ORIGIN, currentTarget } from './api';

async function call(
  method: string,
  path: string,
  token: string,
  body?: unknown,
): Promise<{ status: number; json: unknown }> {
  const response = await fetch(`${API_ORIGIN[currentTarget()]}/api/v1${path}`, {
    method,
    headers: {
      Accept: 'application/json',
      'X-Amigurumi-Client': 'mobile',
      Authorization: `Bearer ${token}`,
      ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const text = await response.text();
  return { status: response.status, json: text ? (JSON.parse(text) as unknown) : null };
}

function parsed<T>(schema: z.ZodType<T>, res: { status: number; json: unknown }, status = 200): T {
  if (res.status !== status) {
    throw new Error(
      `Expected ${String(status)}, got ${String(res.status)}: ${JSON.stringify(res.json)}`,
    );
  }
  return schema.parse(res.json);
}

/** `GET /me/notebook/summary`: its status says whether the Worker has the notebook endpoints at all (404 = not yet). */
export async function notebookSummaryStatus(token: string): Promise<number> {
  return (await call('GET', '/me/notebook/summary', token)).status;
}

export async function notebookSummary(token: string) {
  return parsed(NotebookSummarySchema, await call('GET', '/me/notebook/summary', token));
}

export async function listNotebook(token: string, query = ''): Promise<NotebookNote[]> {
  const suffix = query ? `?${query}` : '';
  return parsed(NotebookNotePageSchema, await call('GET', `/me/notebook/notes${suffix}`, token))
    .items;
}

export async function getNotebookNote(token: string, id: string): Promise<NotebookNote> {
  return parsed(NotebookNoteSchema, await call('GET', `/me/notebook/notes/${id}`, token));
}

export async function createNotebookNoteViaApi(
  token: string,
  body: Record<string, unknown>,
): Promise<NotebookNote> {
  return parsed(NotebookNoteSchema, await call('POST', '/me/notebook/notes', token, body), 201);
}

/** Status only: used to prove another reader (or a deleted account) cannot read or change a note. */
export async function notebookStatus(
  token: string,
  method: 'GET' | 'PATCH' | 'DELETE' | 'POST',
  path: string,
  body?: unknown,
): Promise<number> {
  return (await call(method, `/me/notebook/notes${path}`, token, body)).status;
}
