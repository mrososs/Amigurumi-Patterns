import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  article as buildArticle,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { AdminPattern } from '@amigurumi/contracts';
import { ApiClientError } from '@amigurumi/api-client';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import {
  apiError,
  applyUpdate,
  createFakeApi,
  ok,
  revisionConflict,
} from '../testing/fakeTransport.ts';
import { samplePattern } from '../testing/fixtures.ts';
import { createLeaveGuard } from './useLeaveGuard.ts';
import { conflictRevision, usePatternDraft, type PatternDraft } from './usePatternDraft.ts';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
});

function report(draft: PatternDraft, doc: ArticleDocument) {
  const candidate = editorJsonToArticle(doc.content, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
}

function start(api: ReturnType<typeof createFakeApi>, pattern: AdminPattern = samplePattern()) {
  const draft = usePatternDraft({
    client: api.client,
    pattern,
    autosaveDelay: 0,
    applyRemoteContent: () => undefined,
  });
  drafts.push(draft);
  report(draft, pattern.article);
  return draft;
}

const edited = (base: ArticleDocument, text: string) =>
  buildArticle([...base.content.content, paragraph(`added_${text}`, text)], base.revision);

describe('409 revision_conflict: the stored revision comes from details[0].message', () => {
  it('parses it, ignoring anything that is not a positive integer', () => {
    const conflict = (message: string) =>
      new ApiClientError({
        code: 'revision_conflict',
        status: 409,
        details: [{ path: 'revision', message }],
      });
    expect(conflictRevision(conflict('7'))).toBe(7);
    expect(conflictRevision(conflict('0'))).toBeNull();
    expect(conflictRevision(conflict('abc'))).toBeNull();
    expect(conflictRevision(conflict('2.5'))).toBeNull();
    expect(
      conflictRevision(new ApiClientError({ code: 'revision_conflict', status: 409 })),
    ).toBeNull();
    expect(conflictRevision(new Error('x'))).toBeNull();
  });

  it('"keep mine" resends with expectedRevision = current and revision = current + 1, without fetching', async () => {
    const stored = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: (r) =>
        (r.body as { expectedRevision: number }).expectedRevision === 7
          ? ok(applyUpdate({ ...stored, article: buildArticle([paragraph('x', 'y')], 8) }, r.body))
          : revisionConflict(7),
      // The conflict dialog's details cannot be loaded; resolving must not depend on them.
      adminGetPattern: () => apiError('internal_error'),
    });
    const draft = start(api, stored);
    const mine = edited(stored.article, 'Mine');
    report(draft, mine);

    expect(await draft.save('manual')).toBe('conflict');
    await vi.waitFor(() => {
      expect(draft.conflict.value?.loading).toBe(false);
    });
    expect(draft.conflict.value?.currentRevision).toBe(7);
    expect(draft.conflict.value?.failed).toBe(true);

    expect(await draft.keepMine()).toBe('saved');
    const second = api.calls('adminUpdatePattern')[1]?.body as {
      expectedRevision: number;
      article: ArticleDocument;
    };
    expect(second.expectedRevision).toBe(7);
    expect(second.article.revision).toBe(8);
    expect(second.article.content).toEqual(mine.content);
    expect(draft.revision.value).toBe(8);
  });

  it('keeps asking again if the stored revision moved once more while resolving', async () => {
    const stored = samplePattern();
    const answers = [3, 4];
    const api = createFakeApi({
      adminUpdatePattern: () => revisionConflict(answers.shift() ?? 9),
      adminGetPattern: () => ok(stored),
    });
    const draft = start(api, stored);
    report(draft, edited(stored.article, 'Mine'));
    await draft.save('manual');
    expect(await draft.keepMine()).toBe('conflict');
    await vi.waitFor(() => {
      expect(draft.conflict.value?.currentRevision).toBe(4);
    });
    expect(draft.conflictOpen.value).toBe(true);
  });
});

describe('a save that fails because of the network or the server', () => {
  const offline = () => {
    throw new ApiClientError({ code: 'network', status: 0 });
  };

  it.each([
    ['network', offline],
    ['internal_error', () => apiError('internal_error')],
  ])(
    '%s: the edit stays unsaved, the leave guard stays armed, Retry saves it',
    async (code, fail) => {
      let down = true;
      const stored = samplePattern();
      const api = createFakeApi({
        adminUpdatePattern: (r) => (down ? fail() : ok(applyUpdate(stored, r.body))),
      });
      const draft = start(api, stored);
      draft.form.summary = 'Changed while offline';

      expect(await draft.save('manual')).toBe('error');
      expect(draft.saveState.value).toBe('error');
      expect(draft.saveError.value).toBe(code);
      expect(draft.dirty.value).toBe(true);

      const guard = createLeaveGuard({
        isDirty: () => draft.dirty.value,
        confirmLeave: () => Promise.resolve(false),
      });
      expect(await guard.check()).toBe(false);

      down = false;
      expect(await draft.save('manual')).toBe('saved');
      expect(draft.saveState.value).toBe('saved');
      expect(draft.saveError.value).toBeNull();
      expect(draft.dirty.value).toBe(false);
      expect(await guard.check()).toBe(true);
    },
  );

  it('maps a server rejection with article paths onto the blocks, and clears it when the text changes', async () => {
    const stored = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: () =>
        apiError('validation_failed', [
          { path: 'article.content.content.1.attrs.id', message: 'Duplicate block id' },
          { path: 'slug', message: 'Use letters, digits and single hyphens' },
        ]),
    });
    const draft = start(api, stored);
    report(draft, edited(stored.article, 'More'));
    expect(await draft.save('manual')).toBe('error');
    expect(draft.saveDetails.value).toHaveLength(2);
    expect(draft.serverIssues.value.map((i) => i.code)).toContain('block_id');
    expect(draft.serverIssues.value.find((i) => i.code === 'block_id')?.blockId).toMatch(/^b_/u);

    report(draft, edited(stored.article, 'Even more'));
    expect(draft.serverIssues.value).toEqual([]);
  });
});

describe('one save in flight at a time', () => {
  function deferred() {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    return { gate, release };
  }

  it('queues the latest state behind the running save and never reuses a revision', async () => {
    const stored = samplePattern();
    let current = stored;
    let running = 0;
    let maxRunning = 0;
    const first = deferred();
    const api = createFakeApi({
      adminUpdatePattern: async (r) => {
        running += 1;
        maxRunning = Math.max(maxRunning, running);
        if (api.calls('adminUpdatePattern').length === 1) await first.gate;
        current = applyUpdate(current, r.body);
        running -= 1;
        return ok(current);
      },
    });
    const draft = start(api, stored);

    report(draft, edited(stored.article, 'One'));
    const a = draft.save('manual');
    // Edits made while the first save runs, saved three times over: one follow-up save, with the latest text.
    report(draft, edited(stored.article, 'Two'));
    const b = draft.save('manual');
    report(draft, edited(stored.article, 'Three'));
    const c = draft.save('manual');
    const d = draft.save('auto');
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);

    first.release();
    expect(await a).toBe('saved');
    expect(await b).toBe('saved');
    expect(await c).toBe('saved');
    expect(await d).toBe('saved');

    expect(maxRunning).toBe(1);
    const requests = api.calls('adminUpdatePattern');
    expect(requests).toHaveLength(2);
    const bodies = requests.map(
      (r) => r.body as { expectedRevision: number; article: ArticleDocument },
    );
    expect(bodies.map((x) => x.expectedRevision)).toEqual([1, 2]);
    expect(bodies.map((x) => x.article.revision)).toEqual([2, 3]);
    expect(JSON.stringify(bodies[1]?.article.content)).toContain('Three');
    expect(draft.revision.value).toBe(3);
    expect(draft.dirty.value).toBe(false);
  });

  it('does not send a second request when nothing changed during the first', async () => {
    const stored = samplePattern();
    const gate = deferred();
    const api = createFakeApi({
      adminUpdatePattern: async (r) => {
        await gate.gate;
        return ok(applyUpdate(stored, r.body));
      },
    });
    const draft = start(api, stored);
    draft.form.summary = 'Once';
    const a = draft.save('manual');
    const b = draft.save('manual');
    gate.release();
    await Promise.all([a, b]);
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
  });
});
