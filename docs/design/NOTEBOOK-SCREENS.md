# My Notebook (دفتر ملاحظاتي): screens, states and flows

A small private notebook for crochet makers: delivery dates, shopping lists, tools, ideas. It is **not** a project manager (no stitch or
round counters, inventory, invoicing, CRM or subscriptions) and it is separate from pattern annotations (`StickyNote`, `Highlight`).
Contract and backend requirements: [`docs/integration/NOTEBOOK.md`](../integration/NOTEBOOK.md). Code: `apps/mobile/src/features/notebook/`.

Design rules followed: the existing tokens only (cards use the `--ag-hl-*` highlight colours like sticky notes), Lucide icons, logical CSS
only (Arabic RTL and English LTR from one stylesheet), 48 px targets, light, dark and sepia themes, single column from 360 px. The screens
are **not** screenshot-protected (the reader's own words; the native content-protection scope is for pattern text only).

## Navigation change

The bottom bar now has **five** tabs: Home, Explore, My Library, **My Notebook**, Profile.

| Tab             | Route                          | Arabic label | English label |
| --------------- | ------------------------------ | ------------ | ------------- |
| Home            | `/tabs/home`                   | الرئيسية     | Home          |
| Explore         | `/tabs/explore`                | استكشاف      | Explore       |
| My Library      | `/tabs/library`                | مكتبتي       | My Library    |
| **My Notebook** | `/tabs/notes` (`requiresAuth`) | ملاحظاتي     | My Notebook   |
| Profile         | `/tabs/profile`                | حسابي        | Profile       |

Five labels at 360 px: each tab shrinks (`min-inline-size: 0`), the pill is 48 px and the label 10.5 px at 380 px and below, and a label that
is still too long **wraps** (never ellipsis, never truncated Arabic). The bar keeps `min-block-size: 72px + safe-area-inset-bottom` and the
`8px + inset` bottom padding, so the mini-player and gesture-bar spacing are unchanged (only the horizontal padding went from 8 px to 2 px).

Other routes (all `requiresAuth`, none `protectContent`):

| Route                 | Screen                                                       |
| --------------------- | ------------------------------------------------------------ |
| `/tabs/notes`         | Notebook home                                                |
| `/notebook/new?type=` | Editor, create (`note`, `checklist`, `delivery`, `shopping`) |
| `/notebook/:id`       | Note details                                                 |
| `/notebook/:id/edit`  | Editor, edit                                                 |

Library, Reminders (`/reminders`) also shows reminders that belong to notebook notes (read-only rows that link to the note).
A signed-out reader on any of these sees the shared sign-in prompt (`SignInPrompt`), including after the session is lost.

## The 14 states and how to reach each one

In mock mode sign in as the demo reader (`demo@amigurumi.test`); the fixtures (`packages/api-client/src/mock/fixtures/notebook.ts`) hold eight
realistic Arabic and English notes. A newly registered reader starts with an empty notebook.

| #   | State                  | Screen / component                                                      | How to see it (mock)                                                        |
| --- | ---------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------------------------- |
| 1   | Overview               | `NotebookPage`: search, category chips, pinned + recent sections, cards | Notes tab                                                                   |
| 2   | Empty notebook         | `EmptyState` with "Write a note"                                        | Register a new reader and open the Notes tab                                |
| 3   | Create general note    | `NoteEditorPage` (`type=note`)                                          | "+" then Note                                                               |
| 4   | Create checklist       | editor with `ItemsEditor`                                               | "+" then Checklist                                                          |
| 5   | Create delivery        | editor with customer, due date, reminder                                | "+" then Delivery                                                           |
| 6   | Create shopping list   | editor with items and quantities                                        | "+" then Shopping list                                                      |
| 7   | Details                | `NoteDetailPage`, interactive `ChecklistView`                           | Open any card                                                               |
| 8   | Edit                   | `NoteEditorPage` (edit)                                                 | Details, pencil                                                             |
| 9   | Search and filter      | `SearchField` (server `q`, 300 ms), `CategoryChips`, `ListControls`     | Type "افكار", choose a category, Open / Completed, sort by due date         |
| 10  | Pinned                 | "Pinned" section, pin icon on the card                                  | Demo note "تسليم دمية لومي لسارة"; pin / unpin on the details screen        |
| 11  | Completed              | Completed filter, check badge, struck-through title                     | Completed chip, or "Mark as completed" on the details screen                |
| 12  | Archived               | Active / Archived switch; archive / restore                             | Archived switch (demo has one archived note); Archive on the details screen |
| 13  | Delete confirmation    | `DeleteNoteDialog` (`role="alertdialog"`)                               | Details or editor, Delete                                                   |
| 14  | Reminder configuration | `ReminderField` in the editor                                           | Editor, "Remind me" (date, time, hint about device notifications)           |

Also present and demonstrable: loading skeletons (first load), error state with Retry (stop the API or use the fault injector), "no matches"
with Clear filters, "Show more" paging (page size 50), "Not saved yet / Retry" badge, the "Changed somewhere else" dialog, the draft offer
and the leave-without-saving dialog.

## Components

| Component                                                                                 | Role                                                                                 |
| ----------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| `pages/NotebookPage.vue`                                                                  | Notebook home: title, search, chips, controls, sections, FAB, chooser                |
| `pages/NoteDetailPage.vue`                                                                | Details, interactive checklist, complete, pin, archive / restore, delete             |
| `pages/NoteEditorPage.vue`                                                                | Create and edit, validation, drafts, leave guard, conflict, archive / delete         |
| `components/NoteCard.vue`                                                                 | Sticky-note card: colour, preview, progress bar, due chip, pin, reminder, sync badge |
| `components/DueChip.vue`                                                                  | Due date chip: today, tomorrow, overdue (error colour and icon), done                |
| `components/CategoryChips.vue`                                                            | Six categories with counts from `getNotebookSummary`                                 |
| `components/ListControls.vue`                                                             | Active / Archived, Open / Completed, sort                                            |
| `components/TypeChooserSheet.vue`                                                         | "+" chooser: Note, Checklist, Delivery, Shopping list                                |
| `components/NoteForm.vue` + `ItemsEditor`, `DueField`, `ReminderField`, `NoteColorPicker` | Editor fields                                                                        |
| `components/ChecklistView.vue`                                                            | Details checklist (48 px checkbox rows)                                              |
| `components/SyncBadge.vue`                                                                | "Not saved yet" with Retry, or "Changed somewhere else"                              |
| `components/NotebookDialog.vue`, `ConflictDialog`, `DeleteNoteDialog`, `DraftOfferDialog` | Confirmations (`alertdialog`)                                                        |
| `components/NotebookPrototypeNote.vue`                                                    | "Prototype" notice, **mock mode only**                                               |
| `features/library/components/NotebookReminderRow.vue`                                     | Read-only reminder row in Library, links to the note                                 |

Logic (no UI): `lib/model.ts` (types, progress, due state, query), `lib/validation.ts` (contract validation by `path`), `lib/noteSync.ts`
(optimistic sync), `lib/drafts.ts`, `lib/conflict.ts`; `composables/useNotebook.ts` (pinia store scoped to the reader),
`useNoteEditor`, `useNoteActions`, `useLeaveGuard`, `useDebouncedValue`.

## Data, persistence and safety

- **The server is authoritative.** Every read and write goes through the typed API client. Nothing is stored in `localStorage`,
  `sessionStorage` or IndexedDB (a test scans the feature for it).
- **Optimistic writes with rollback.** Ticking an item, pinning or completing shows at once and sends ONE partial `PATCH` per note at a
  time, guarded by `expectedUpdatedAt`. Edits made while a request is in flight go out in the next one. A refusal (400, 404...) rolls the
  screen back and says so.
- **Failed network writes stay visible.** The note shows "Not saved yet" with Retry; the same in-memory write queue as the reader
  (`writeQueue.ts`) retries on a back-off timer, when the device is back online and when the app resumes. Nothing is dropped silently.
  Closing the app loses a write that is still waiting, and the UI says it is not saved yet while it waits.
- **`409 revision_conflict`.** The current `updatedAt` is read from `details[0].message` (the timestamp is picked out of the text). The reader
  chooses "Keep my changes" (resend only my changed fields against the current version) or "Load the latest" (drop mine). The dialog cannot be dismissed.
- **Ids.** Notes and items get client-generated UUIDv7 ids (the reader's `uuidv7`). A note created offline is sent later with the same id;
  `createNotebookNote` answers `201` or, for a replay, `200`; both are success and never create a duplicate.
- **Drafts.** Unsaved editor content is kept per reader in memory (key includes the user id), offered when the editor opens again
  ("Restore draft" / "Start fresh"), cleared after a save, and asking before leaving a changed editor. Drafts survive leaving the screen,
  not an app restart: note text is private and the app never writes it to browser storage. Persisting a draft across restarts would need the
  encrypted native store for note content (not built: the secure session plugin keeps the sign-in refresh token only, never note text).
- **User scoping.** `useNotebookStore` watches the session user id (synchronously). On sign-out, session loss, account deletion and a
  different account signing in it drops every note, queued write, draft and the cached `listNotebookNotes`, `getNotebookSummary` and
  `getNotebookNote` answers, and ignores answers still in flight. Unit-tested for the account switch.
- **Reminders.** The note's `reminder` (`date`, `time`, device time zone) is mirrored by the server into the one `reminders` list
  (`repeat: once`, `notebookNoteId`). Library Reminders shows such rows read-only. There is no second notification system. **Delivery of the
  notification is a native task of another track**: the editor hint says reminders are delivered as notifications on this device when notifications
  are allowed. Not verified on a device.

## User flows

**Create a delivery note.** Notes tab, "+", Delivery. Enter a title (for example "Delivery for Sara"), the customer name, a due date, switch
"Remind me" on and pick the reminder date and time. Save. The reader lands on the note; the card shows the due chip (red when overdue) and
the bell. If the network is down the note is kept as "Not saved yet" and created later with the same id.

**Shopping checklist.** "+", Shopping list. Add items ("Add item" or Enter in a row), give each a quantity ("3 skeins"), reorder with the
up and down buttons, Save. On the details screen tick items as you shop: the progress bar on the card follows. "Mark as completed" finishes the list.

**Search.** Type in the search field (Arabic or English). After 300 ms the server searches titles, text, items and customer names, ignoring
case, diacritics and alef / yeh forms. Combine with a category chip, Open / Completed and a sort. "Clear filters" resets everything.

**Archive and restore.** Details, Archive. The note leaves the active list (its reminder is paused). Switch to Archived to find it, open it
and Restore (the reminder resumes if still in the future). Delete is permanent and asks first.

## What is mock and what is not verified

- The mock adapter (`packages/api-client/src/mock/handlers/notebook.ts`) implements `docs/integration/NOTEBOOK.md` in memory. It is **not
  live persistence**: data resets on reload, and the UI shows the existing prototype notice only in mock mode.
- Assumptions the mock makes where the contract is silent (Track B should confirm): the summary counts `pinned`, `completed` and per-category
  numbers over **active** notes, `archived` over archived notes; creating with an id that belongs to another reader answers `409 conflict`;
  "still in the future" for reminders reads the local date and time as UTC.
- Not verified against the Worker (it has no notebook endpoints yet), nor on a device. The Playwright acceptance spec
  `tests/e2e/specs/live/reader-notebook.spec.ts` skips itself while `GET /me/notebook/summary` answers 404.
