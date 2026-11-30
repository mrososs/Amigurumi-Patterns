import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick } from 'vue';
import {
  article as buildArticle,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { AdminPattern } from '@amigurumi/contracts';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { contentSignature } from '../model/saveRequest.ts';
import { apiError, applyUpdate, createFakeApi, ok } from '../testing/fakeTransport.ts';
import { CATEGORY_ID, PATTERN_ID, samplePattern } from '../testing/fixtures.ts';
import { usePatternDraft, type PatternDraft } from './usePatternDraft.ts';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((draft) => {
    draft.dispose();
  });
  vi.useRealTimers();
});

/** What the editor reports for a document: its signature immediately, its validation result after the debounce. */
function report(draft: PatternDraft, article: ArticleDocument) {
  const candidate = editorJsonToArticle(article.content, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
}

function start(options: {
  pattern: AdminPattern | null;
  api: ReturnType<typeof createFakeApi>;
  autosaveDelay?: number;
  applyRemoteContent?: (pattern: AdminPattern) => void;
}) {
  const draft = usePatternDraft({
    client: options.api.client,
    pattern: options.pattern,
    defaults: { categoryId: CATEGORY_ID, designerName: 'Hadeel' },
    autosaveDelay: options.autosaveDelay ?? 0,
    applyRemoteContent: options.applyRemoteContent ?? (() => undefined),
  });
  drafts.push(draft);
  if (options.pattern) report(draft, options.pattern.article);
  return draft;
}

function edited(base: ArticleDocument, text: string): ArticleDocument {
  return buildArticle([...base.content.content, paragraph(`added_${text}`, text)], base.revision);
}

describe('creating', () => {
  it('posts a new pattern with article revision 1 and then tracks the stored one', async () => {
    const stored = samplePattern();
    const api = createFakeApi({
      adminCreatePattern: () => ok(stored, 201),
    });
    const draft = start({ pattern: null, api });
    draft.form.title = 'Badr and Anis';
    report(draft, buildArticle([paragraph('first', 'Hello')], 9));

    expect(draft.dirty.value).toBe(true);
    expect(await draft.save('manual')).toBe('saved');

    const [request] = api.calls('adminCreatePattern');
    const body = request?.body as { article: ArticleDocument; slug: string; title: string };
    expect(body.article.revision).toBe(1);
    expect(body.slug).toBe('badr-and-anis');
    expect(draft.patternId.value).toBe(PATTERN_ID);
    expect(draft.revision.value).toBe(1);
    expect(draft.dirty.value).toBe(false);
    expect(draft.saveState.value).toBe('saved');
  });

  it('does not send anything while the form or the article is invalid', async () => {
    const api = createFakeApi({ adminCreatePattern: () => ok(samplePattern(), 201) });
    const draft = start({ pattern: null, api });
    report(draft, buildArticle([paragraph('first', 'Hello')]));
    expect(await draft.save('manual')).toBe('blocked');
    expect(draft.formIssues.value.map((i) => i.field)).toContain('title');
    expect(draft.showFormErrors.value).toBe(true);

    draft.form.title = 'Title';
    // An empty article is invalid.
    draft.setCheck(checkArticle(editorJsonToArticle({ type: 'doc', content: [] }, 1)));
    expect(await draft.save('manual')).toBe('blocked');
    expect(api.requests).toHaveLength(0);
    expect(draft.saveState.value).toBe('blocked');
  });

  it('keeps the slug in step with the title until the author edits it', async () => {
    const draft = start({ pattern: null, api: createFakeApi() });
    draft.form.title = 'Badr & Anis';
    await nextTick();
    expect(draft.form.slug).toBe('badr-anis');
    draft.form.slugTouched = true;
    draft.form.slug = 'custom';
    draft.form.title = 'Another title';
    await nextTick();
    expect(draft.form.slug).toBe('custom');
  });

  it('suggests an Arabic slug for an Arabic title', async () => {
    const draft = start({ pattern: null, api: createFakeApi() });
    draft.form.title = 'ميدالية أرنب صغيرة';
    await nextTick();
    expect(draft.form.slug).toBe('ميدالية-أرنب-صغيرة');
    expect(draft.formIssues.value.some((i) => i.field === 'slug')).toBe(false);
  });
});

describe('updating with expectedRevision', () => {
  it('sends only the changed fields and no article for a metadata-only edit', async () => {
    const pattern = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: (r) => ok(applyUpdate(pattern, r.body)),
    });
    const draft = start({ pattern, api });
    draft.form.summary = 'A new summary';

    expect(await draft.save('manual')).toBe('saved');
    const body = api.calls('adminUpdatePattern')[0]?.body as Record<string, unknown>;
    expect(body).toEqual({ summary: 'A new summary', expectedRevision: 1 });
    expect(draft.revision.value).toBe(1);
  });

  it('sends revision = expected + 1 with a content change and adopts the stored revision', async () => {
    const pattern = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: (r) => {
        const body = r.body as { article: ArticleDocument };
        return ok(applyUpdate(pattern, { article: body.article }));
      },
    });
    const draft = start({ pattern, api });
    report(draft, edited(pattern.article, 'More text'));

    expect(await draft.save('manual')).toBe('saved');
    const body = api.calls('adminUpdatePattern')[0]?.body as {
      article: ArticleDocument;
      expectedRevision: number;
    };
    expect(body.expectedRevision).toBe(1);
    expect(body.article.revision).toBe(2);
    expect(draft.revision.value).toBe(2);
    expect(draft.dirty.value).toBe(false);
  });

  it('does nothing when nothing changed', async () => {
    const api = createFakeApi();
    const draft = start({ pattern: samplePattern(), api });
    expect(draft.dirty.value).toBe(false);
    expect(await draft.save('manual')).toBe('none');
    expect(api.requests).toHaveLength(0);
  });

  it('reports a failed save without losing the edit', async () => {
    const api = createFakeApi({ adminUpdatePattern: () => apiError('internal_error') });
    const draft = start({ pattern: samplePattern(), api });
    draft.form.summary = 'Changed';
    expect(await draft.save('manual')).toBe('error');
    expect(draft.saveState.value).toBe('error');
    expect(draft.saveError.value).toBe('internal_error');
    expect(draft.dirty.value).toBe(true);
  });
});

describe('revision conflict', () => {
  const stored = samplePattern();
  const theirs = samplePattern({
    title: 'Edited by someone else',
    article: buildArticle([paragraph('theirs', 'Their text')], 4),
  });

  function conflictApi() {
    let patched = 0;
    const api = createFakeApi({
      adminUpdatePattern: (r) => {
        patched += 1;
        const body = r.body as { expectedRevision: number };
        return body.expectedRevision === theirs.article.revision
          ? ok(applyUpdate(theirs, r.body))
          : apiError('revision_conflict');
      },
      adminGetPattern: () => ok(theirs),
    });
    return { api, patched: () => patched };
  }

  it('opens the resolution dialog, loads their version and overwrites nothing', async () => {
    const { api, patched } = conflictApi();
    const draft = start({ pattern: stored, api });
    report(draft, edited(stored.article, 'My text'));

    expect(await draft.save('manual')).toBe('conflict');
    expect(draft.saveState.value).toBe('conflict');
    expect(draft.conflictOpen.value).toBe(true);
    await vi.waitFor(() => {
      expect(draft.conflict.value?.theirs?.title).toBe(theirs.title);
    });
    expect(patched()).toBe(1);

    // Saving again must not retry silently: it re-opens the dialog and sends nothing.
    draft.closeConflict();
    expect(await draft.save('manual')).toBe('conflict');
    expect(draft.conflictOpen.value).toBe(true);
    expect(patched()).toBe(1);
  });

  it('"reload theirs" replaces the editor content and the form and sends no write', async () => {
    const { api, patched } = conflictApi();
    const applied: AdminPattern[] = [];
    const draft = start({
      pattern: stored,
      api,
      applyRemoteContent: (p) => applied.push(p),
    });
    draft.form.title = 'My title';
    report(draft, edited(stored.article, 'My text'));
    await draft.save('manual');
    await vi.waitFor(() => {
      expect(draft.conflict.value?.theirs).not.toBeNull();
    });

    expect(await draft.reloadTheirs()).toBe(true);
    expect(applied).toEqual([theirs]);
    expect(draft.form.title).toBe(theirs.title);
    expect(draft.revision.value).toBe(4);
    expect(draft.conflictOpen.value).toBe(false);
    expect(draft.saveState.value).toBe('idle');
    expect(patched()).toBe(1);

    // The editor reports the replaced content: that is the new stored baseline, not an unsaved edit.
    report(draft, theirs.article);
    expect(draft.dirty.value).toBe(false);
  });

  it('"keep mine" saves my version on top of the stored revision, in full', async () => {
    const { api } = conflictApi();
    const draft = start({ pattern: stored, api });
    draft.form.title = 'My title';
    const mine = edited(stored.article, 'My text');
    report(draft, mine);
    await draft.save('manual');
    await vi.waitFor(() => {
      expect(draft.conflict.value?.theirs).not.toBeNull();
    });

    expect(await draft.keepMine()).toBe('saved');
    const second = api.calls('adminUpdatePattern')[1]?.body as Record<string, unknown> & {
      article: ArticleDocument;
    };
    expect(second.expectedRevision).toBe(4);
    expect(second.article.revision).toBe(5);
    expect(contentSignature(second.article)).toBe(contentSignature(mine));
    expect(second.title).toBe('My title');
    expect(second).toHaveProperty('slug');
    expect(draft.conflictOpen.value).toBe(false);
    expect(draft.saveState.value).toBe('saved');
  });

  it('shows a failure when their version cannot be loaded and still sends nothing', async () => {
    const api = createFakeApi({
      adminUpdatePattern: () => apiError('revision_conflict'),
      adminGetPattern: () => apiError('internal_error'),
    });
    const draft = start({ pattern: stored, api });
    report(draft, edited(stored.article, 'Mine'));
    await draft.save('manual');
    await vi.waitFor(() => {
      expect(draft.conflict.value?.failed).toBe(true);
    });
    expect(await draft.reloadTheirs()).toBe(false);
    expect(await draft.keepMine()).toBe('error');
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
  });
});

describe('autosave', () => {
  it('saves a draft once, after the delay, and never while a save is pending', async () => {
    vi.useFakeTimers();
    const pattern = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: (r) => ok(applyUpdate(pattern, r.body)),
    });
    const draft = start({ pattern, api, autosaveDelay: 2000 });
    expect(draft.autosaveEnabled.value).toBe(true);

    draft.form.summary = 'One';
    await nextTick();
    await vi.advanceTimersByTimeAsync(1500);
    draft.form.summary = 'Two';
    await nextTick();
    await vi.advanceTimersByTimeAsync(1500);
    expect(api.calls('adminUpdatePattern')).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(600);
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
    expect(draft.saveState.value).toBe('saved');
  });

  it('is off for published patterns and for patterns that were never saved', async () => {
    vi.useFakeTimers();
    const published = samplePattern({ status: 'published' });
    const api = createFakeApi({ adminUpdatePattern: (r) => ok(applyUpdate(published, r.body)) });
    const live = start({ pattern: published, api, autosaveDelay: 1000 });
    expect(live.autosaveEnabled.value).toBe(false);
    live.form.summary = 'Edited';
    await nextTick();
    await vi.advanceTimersByTimeAsync(5000);
    expect(api.requests).toHaveLength(0);
    expect(live.dirty.value).toBe(true);

    const fresh = start({ pattern: null, api: createFakeApi(), autosaveDelay: 1000 });
    expect(fresh.autosaveEnabled.value).toBe(false);
  });

  it('does not autosave an invalid article', async () => {
    vi.useFakeTimers();
    const pattern = samplePattern();
    const api = createFakeApi({ adminUpdatePattern: (r) => ok(applyUpdate(pattern, r.body)) });
    const draft = start({ pattern, api, autosaveDelay: 1000 });
    draft.setCheck(checkArticle(editorJsonToArticle({ type: 'doc', content: [] }, 1)));
    draft.setSignature('changed');
    await nextTick();
    await vi.advanceTimersByTimeAsync(3000);
    expect(api.requests).toHaveLength(0);
    expect(draft.saveState.value).toBe('blocked');
  });
});
