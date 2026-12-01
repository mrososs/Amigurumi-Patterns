# My Notebook (دفتر ملاحظاتي): contract and backend requirements

A small personal notebook for crochet makers: delivery dates, shopping lists, tool lists, ideas, measurements.
It is **separate from pattern annotations** (`StickyNote`, `Highlight`), which belong to article text. Notebook notes never reference a pattern.
It is not a project manager, inventory, accounting or CRM tool, and must not grow into one.

Code: `packages/contracts/src/notebook.ts` (schemas, `checkNotebookNoteRules`), eight operations in `routes.ts` (contract update 3, 100 total).

## Data model

Stable ids, owner, `createdAt`/`updatedAt` on every note. Suggested D1 tables (Track B owns the final SQL):

| Table            | Columns                                                                                                                                                                                                                                                                                                                                                   |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `notebook_notes` | `id` (UUIDv7, client may supply), `user_id` (FK, cascade), `type` (`note\|checklist\|delivery\|shopping`), `title`, `body`, `customer_name?`, `category` (6 fixed values), `color` (6 values), `pinned`, `due_date?` (date), `reminder_date?`, `reminder_time?`, `reminder_tz?`, `completed`, `completed_at?`, `archived_at?`, `created_at`, `updated_at` |
| `notebook_items` | `id` (UUIDv7, client-generated), `note_id` (FK, cascade), `position`, `text`, `done`, `quantity?`                                                                                                                                                                                                                                                         |

Indexes: `(user_id, archived_at, pinned DESC, updated_at DESC)`, `(user_id, due_date)`, `(user_id, category)`. Item order is the array order (`position`).
Categories are the six predefined values: `general`, `orders`, `deliveries`, `shopping`, `tools`, `ideas`. **Custom categories are not included in this first release** (kept out to avoid complexity; additive later).

### Field rules (shared helper `checkNotebookNoteRules`, run on the merged note)

- A note needs a title, some text, or at least one item.
- `items` only on `checklist` and `shopping`; `customerName` only on `delivery`; `quantity` only on `shopping`; item ids unique.
- Limits: title 120, body 10 000, 100 items, item text 200, quantity 40, customer name 80.

## Operations (all `auth: user`, base `/api/v1`)

| Operation                                     | Route                              | Notes                                                                                                                                                                                                                           |
| --------------------------------------------- | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `listNotebookNotes`                           | `GET /me/notebook/notes`           | `page`, `pageSize` (≤100), `q`, `category`, `type`, `view=active\|archived`, `completed`, `pinned`, `sort=updated\|created\|due`. Pinned first, then `sort`; `due` puts notes without a date last. Standard pagination envelope |
| `getNotebookSummary`                          | `GET /me/notebook/summary`         | counts: active, archived, pinned, completed, per category                                                                                                                                                                       |
| `getNotebookNote`                             | `GET /me/notebook/notes/{id}`      | another reader's id → `404`                                                                                                                                                                                                     |
| `createNotebookNote`                          | `POST /me/notebook/notes`          | optional client `id`. Existing id of the same reader → `200` + stored note (idempotent replay); new → `201`                                                                                                                     |
| `updateNotebookNote`                          | `PATCH /me/notebook/notes/{id}`    | partial + required `expectedUpdatedAt`; stale → `409 revision_conflict` with the current `updatedAt` in `details[0].message`. Pin, complete, check items, due date, reminder all use this                                       |
| `archiveNotebookNote` / `restoreNotebookNote` | `POST …/{id}/archive`, `…/restore` | archive pauses the reminder; restore resumes it if still in the future                                                                                                                                                          |
| `deleteNotebookNote`                          | `DELETE /me/notebook/notes/{id}`   | hard delete, removes the linked reminder                                                                                                                                                                                        |

Errors use the existing `ApiError` shapes. Validation failures are `400 validation_failed` with `details[].path` = the field (`title`, `items`, `customerName`).

Search: case-insensitive substring over title, body, item text and customer name, with Arabic normalisation (diacritics, tatweel, alef/yeh forms) applied to both sides, the same normaliser as pattern search.

## Reminders: one notification system

`NotebookNote.reminder` is `{date, time, timezone} | null` (one-off, local time, **no pattern needed**).
The server mirrors it into the **existing `reminders` table** as `repeat = 'once'`, `patternId = null`, `title` = note title (or its first line),
and sets the new optional `Reminder.notebookNoteId`. Therefore:

- `listReminders` returns notebook reminders too, so the app's local-notification scheduler reads a single list.
- Linked reminders are managed only through the note. `updateReminder` and `deleteReminder` on a linked reminder answer `409 conflict`.
- Archiving pauses (`enabled = false`), restoring re-enables if still in the future, completing the note disables it, deleting the note deletes it.
- Clients never send `notebookNoteId` (`ReminderInput` rejects it).
- Delivery of the reminder: local notifications on the device where possible. **No server push is claimed**; push is a dry run today.

## Privacy and security (mandatory)

- Only the authenticated owner can read or write a note. Foreign ids are `404` (never `403`) on get, patch, archive, restore, delete.
- **No admin route** reaches notebook content, nothing in `/admin/*` mentions it (contract test `notebook.test.ts`), the admin user list shows no counts of notes.
- Not public, never in analytics: `AnalyticsEvent` has a closed list of names and flat primitive props; note text, titles, customer names and shopping items must never be sent. Do not log request bodies for these routes.
- `DELETE /me` (account deletion) removes every note, item and linked reminder in the same transaction.
- Server-side isolation tests must prove: list excludes others' notes, get/patch/archive/restore/delete of another reader's id is 404 and changes nothing, search never leaks across users, deleting an account removes the rows.

## Client behaviour (frontend track)

- The server is authoritative. Drafts are kept **in memory per signed-in user** and, for unsaved editor content, in a user-scoped store that is cleared on logout and account switch; nothing is ever shown to another user.
- Offline: edits are queued in memory and retried; the UI says "not saved yet" until the server confirms; nothing is silently dropped.
- Notebook screens are **not** screenshot-protected (the user's own notes); pattern text quoted in pattern notes is.

## Backend tasks for Track B

1. Migration + tables above; handlers for the 8 operations with the rules helper and optimistic concurrency.
2. Reminder mirroring (`notebookNoteId`) and `409` on linked reminders.
3. Cascade in account deletion.
4. Tests: ownership isolation (see above), idempotent replay, stale `expectedUpdatedAt`, archive/restore reminder behaviour, size limits, Arabic search.
5. `protected` flag: the app now protects **every** pattern regardless of the flag in the initial release. Please make `protected` default to `true` for new patterns and set it to `true` for existing rows, so the data matches client behaviour (the dashboard may keep the switch).
