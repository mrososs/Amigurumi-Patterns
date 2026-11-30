import { afterEach, describe, expect, it, vi } from 'vitest';
import type { AdminPattern } from '@amigurumi/contracts';
import { ApiClientError } from '@amigurumi/api-client';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { apiError, applyUpdate, createFakeApi, ok } from '../testing/fakeTransport.ts';
import { COVER_ID, registryWith, samplePattern } from '../testing/fixtures.ts';
import { usePatternDraft, type PatternDraft } from './usePatternDraft.ts';
import { usePublishFlow } from './usePublishFlow.ts';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
});

function setup(pattern: AdminPattern, routes: Parameters<typeof createFakeApi>[0] = {}) {
  const api = createFakeApi(routes);
  const draft = usePatternDraft({
    client: api.client,
    pattern,
    autosaveDelay: 0,
    applyRemoteContent: () => undefined,
  });
  drafts.push(draft);
  const candidate = editorJsonToArticle(pattern.article.content, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
  const notify = vi.fn();
  const notifyError = vi.fn();
  const flow = usePublishFlow({
    client: api.client,
    draft,
    getArticleJson: () => pattern.article.content,
    registry: registryWith({ [COVER_ID]: 'confirmed' }),
    notify,
    notifyError,
  });
  return { api, draft, flow, notify, notifyError };
}

describe('archive', () => {
  it('archives through adminArchivePattern and turns the pattern read-only', async () => {
    const published = samplePattern({ status: 'published' });
    const { api, draft, flow, notify } = setup(published, {
      adminArchivePattern: () => ok({ ...published, status: 'archived' }),
    });
    expect(draft.readOnly.value).toBe(false);
    expect(await flow.archive()).toBe(true);
    expect(api.calls('adminArchivePattern')).toHaveLength(1);
    expect(draft.meta.value.status).toBe('archived');
    expect(draft.readOnly.value).toBe(true);
    expect(draft.autosaveEnabled.value).toBe(false);
    expect(notify).toHaveBeenCalledWith('archived');
  });

  it('saves pending edits first, so nothing is stranded in a read-only pattern', async () => {
    const draftPattern = samplePattern();
    const { api, draft, flow } = setup(draftPattern, {
      adminUpdatePattern: (r) => ok(applyUpdate(draftPattern, r.body)),
      adminArchivePattern: () => ok({ ...draftPattern, status: 'archived' }),
    });
    draft.form.summary = 'Edited just before archiving';
    expect(await flow.archive()).toBe(true);
    expect(api.requests.map((r) => r.operationId)).toEqual([
      'adminUpdatePattern',
      'adminArchivePattern',
    ]);
  });

  it('does not archive when the pending edit cannot be saved, and says why', async () => {
    const { api, draft, flow, notifyError } = setup(samplePattern(), {
      adminUpdatePattern: () => apiError('internal_error'),
    });
    draft.form.summary = 'Edited';
    expect(await flow.archive()).toBe(false);
    expect(api.calls('adminArchivePattern')).toHaveLength(0);
    expect(notifyError).toHaveBeenCalledWith('internal_error');
    expect(draft.meta.value.status).toBe('draft');
  });

  it('never reports success when the API call fails', async () => {
    const { draft, flow, notify, notifyError } = setup(samplePattern({ status: 'published' }), {
      adminArchivePattern: () => {
        throw new ApiClientError({ code: 'network', status: 0 });
      },
    });
    expect(await flow.archive()).toBe(false);
    expect(notify).not.toHaveBeenCalled();
    expect(notifyError).toHaveBeenCalledWith('network');
    expect(draft.meta.value.status).toBe('published');
    expect(draft.readOnly.value).toBe(false);
  });
});

describe('an archived pattern is read-only until restored', () => {
  it('refuses to save (no request, no state change) and offers no autosave', async () => {
    const archived = samplePattern({ status: 'archived' });
    const { api, draft } = setup(archived);
    expect(draft.readOnly.value).toBe(true);
    draft.form.summary = 'Cannot happen from the UI, but must not be sent';
    expect(await draft.save('manual')).toBe('blocked');
    expect(api.requests).toHaveLength(0);
  });

  it('restores to a draft with the return-to-draft operation and becomes editable again', async () => {
    const archived = samplePattern({ status: 'archived' });
    const { api, draft, flow, notify } = setup(archived, {
      adminUnpublishPattern: () => ok({ ...archived, status: 'draft' }),
      adminUpdatePattern: (r) => ok(applyUpdate({ ...archived, status: 'draft' }, r.body)),
    });
    expect(await flow.restore()).toBe(true);
    expect(api.calls('adminUnpublishPattern')).toHaveLength(1);
    expect(draft.meta.value.status).toBe('draft');
    expect(draft.readOnly.value).toBe(false);
    expect(notify).toHaveBeenCalledWith('restored');

    draft.form.summary = 'Now editable';
    expect(await draft.save('manual')).toBe('saved');
  });

  it('keeps it archived and reports the error when restoring fails', async () => {
    const archived = samplePattern({ status: 'archived' });
    const { draft, flow, notifyError, notify } = setup(archived, {
      adminUnpublishPattern: () => apiError('internal_error'),
    });
    expect(await flow.restore()).toBe(false);
    expect(draft.readOnly.value).toBe(true);
    expect(notifyError).toHaveBeenCalledWith('internal_error');
    expect(notify).not.toHaveBeenCalled();
  });
});

describe('unpublish', () => {
  it('reports a failure instead of staying silent', async () => {
    const { flow, notify, notifyError } = setup(samplePattern({ status: 'published' }), {
      adminUnpublishPattern: () => apiError('internal_error'),
    });
    expect(await flow.unpublish()).toBe(false);
    expect(notifyError).toHaveBeenCalledWith('internal_error');
    expect(notify).not.toHaveBeenCalled();
  });
});
