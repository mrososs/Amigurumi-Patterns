import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import {
  article as buildArticle,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { AdminPattern, LicenseStatus } from '@amigurumi/contracts';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { apiError, applyUpdate, createFakeApi, ok } from '../testing/fakeTransport.ts';
import {
  BLOCKED_ID,
  CHECK_ID,
  COVER_ID,
  IMAGE_ID,
  registryWith,
  samplePattern,
} from '../testing/fixtures.ts';
import { usePatternDraft, type PatternDraft } from './usePatternDraft.ts';
import { scheduleToIso, usePublishFlow } from './usePublishFlow.ts';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
});

function setup(options: {
  pattern?: AdminPattern;
  article?: ArticleDocument;
  licenses?: Record<string, LicenseStatus>;
  routes?: Parameters<typeof createFakeApi>[0];
}) {
  const pattern = options.pattern ?? samplePattern();
  const api = createFakeApi({
    adminValidateArticle: (r) => {
      const body = r.body as { article: ArticleDocument };
      return ok({ valid: true, errors: [], article: body.article });
    },
    adminPublishPattern: () => ok({ ...pattern, status: 'published' }),
    ...options.routes,
  });
  const draft = usePatternDraft({
    client: api.client,
    pattern,
    autosaveDelay: 0,
    applyRemoteContent: () => undefined,
  });
  drafts.push(draft);
  const doc = options.article ?? pattern.article;
  const json = doc.content as JSONContent;
  const candidate = editorJsonToArticle(json, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
  const notify = vi.fn();
  const flow = usePublishFlow({
    client: api.client,
    draft,
    getArticleJson: () => json,
    registry: registryWith(options.licenses ?? { [COVER_ID]: 'confirmed' }),
    notify,
  });
  return { api, draft, flow, notify, pattern };
}

const level = (flow: ReturnType<typeof setup>['flow'], id: string) =>
  flow.checklist.value.find((item) => item.id === id)?.level;

describe('publish checklist', () => {
  it('passes for a complete pattern with confirmed media', async () => {
    const { flow } = setup({});
    await flow.show();
    expect(flow.blocked.value).toBe(false);
    expect(level(flow, 'cover')).toBe('pass');
    expect(level(flow, 'article')).toBe('pass');
    expect(level(flow, 'server')).toBe('pass');
  });

  it('blocks when the cover, title, summary or category are missing', async () => {
    const { flow, draft, api } = setup({});
    draft.form.coverMediaId = null;
    draft.form.title = '';
    draft.form.categoryId = '';
    await flow.show();
    expect(level(flow, 'cover')).toBe('fail');
    expect(level(flow, 'text')).toBe('fail');
    expect(level(flow, 'category')).toBe('fail');
    expect(flow.blocked.value).toBe(true);
    expect(await flow.confirm()).toBe(false);
    expect(api.calls('adminPublishPattern')).toHaveLength(0);
  });

  it('blocks when the article is invalid and does not call the server validator', async () => {
    const { flow, draft, api } = setup({});
    draft.setCheck(checkArticle(editorJsonToArticle({ type: 'doc', content: [] }, 1)));
    await flow.show();
    expect(level(flow, 'article')).toBe('fail');
    expect(flow.blocked.value).toBe(true);
    expect(api.calls('adminValidateArticle')).toHaveLength(0);
  });

  it('blocks on images without alt text', async () => {
    const json: JSONContent = {
      type: 'doc',
      content: [
        {
          type: 'paragraph',
          attrs: { id: 'b_abcdefgh0001' },
          content: [{ type: 'text', text: 'x' }],
        },
        { type: 'image', attrs: { id: 'b_abcdefgh0002', mediaId: IMAGE_ID, alt: ' ' } },
      ],
    };
    const pattern = samplePattern();
    const api = createFakeApi({});
    const draft = usePatternDraft({
      client: api.client,
      pattern,
      autosaveDelay: 0,
      applyRemoteContent: () => undefined,
    });
    drafts.push(draft);
    const candidate = editorJsonToArticle(json, 1);
    draft.setSignature(JSON.stringify(candidate.content));
    draft.setCheck(checkArticle(candidate));
    const flow = usePublishFlow({
      client: api.client,
      draft,
      getArticleJson: () => json,
      registry: registryWith({ [COVER_ID]: 'confirmed', [IMAGE_ID]: 'confirmed' }),
      notify: vi.fn(),
    });
    await flow.show();
    expect(level(flow, 'alt')).toBe('fail');
    expect(flow.blocked.value).toBe(true);
  });

  it('treats blocked media as an error and licence-check media as a warning', async () => {
    const withImages = (ids: string[]): ArticleDocument =>
      buildArticle(
        [
          paragraph('intro', 'Intro'),
          ...ids.map((mediaId, index) => ({
            type: 'image' as const,
            attrs: { id: `b_image_${index}_xx`, mediaId, alt: 'Photo' },
          })),
        ],
        1,
      );

    const blocked = setup({
      article: withImages([BLOCKED_ID]),
      licenses: { [COVER_ID]: 'confirmed', [BLOCKED_ID]: 'blocked' },
    });
    await blocked.flow.show();
    expect(level(blocked.flow, 'blocked')).toBe('fail');
    expect(blocked.flow.blocked.value).toBe(true);

    const warned = setup({
      article: withImages([CHECK_ID]),
      licenses: { [COVER_ID]: 'confirmed', [CHECK_ID]: 'licence-check' },
    });
    await warned.flow.show();
    expect(level(warned.flow, 'blocked')).toBe('pass');
    expect(level(warned.flow, 'licence')).toBe('warn');
    // A warning needs an explicit acknowledgement before publishing is possible.
    expect(warned.flow.blocked.value).toBe(true);
    warned.flow.licenceAck.value = true;
    expect(warned.flow.blocked.value).toBe(false);
  });

  it('blocks when the server validation reports errors', async () => {
    const { flow } = setup({
      routes: {
        adminValidateArticle: () =>
          ok({ valid: false, errors: [{ path: 'content', message: 'bad' }], article: null }),
      },
    });
    await flow.show();
    expect(level(flow, 'server')).toBe('fail');
    expect(flow.blocked.value).toBe(true);
  });

  it('refuses a schedule in the past or without a date', () => {
    const { flow } = setup({});
    flow.scheduleOn.value = true;
    flow.scheduleLocal.value = '';
    expect(flow.scheduleInvalid.value).toBe(true);
    flow.scheduleLocal.value = '2001-01-01T10:00';
    expect(flow.scheduleInvalid.value).toBe(true);
    flow.scheduleLocal.value = '2999-01-01T10:00';
    expect(flow.scheduleInvalid.value).toBe(false);
    expect(scheduleToIso('2999-01-01T10:00')).toMatch(/^2999-01-01T/u);
    expect(scheduleToIso('')).toBeNull();
  });
});

describe('publishing', () => {
  it('validates, then publishes with expectedRevision and reports success', async () => {
    const { flow, api, notify, draft } = setup({});
    await flow.show();
    expect(await flow.confirm()).toBe(true);

    expect(api.calls('adminValidateArticle')).toHaveLength(1);
    const [publish] = api.calls('adminPublishPattern');
    expect(publish?.body).toEqual({ expectedRevision: 1 });
    expect(notify).toHaveBeenCalledWith('published');
    expect(flow.open.value).toBe(false);
    expect(draft.meta.value.status).toBe('published');
  });

  it('schedules with scheduledFor', async () => {
    const { flow, api, notify } = setup({});
    flow.scheduleOn.value = true;
    flow.scheduleLocal.value = '2999-06-01T09:30';
    await flow.show();
    expect(await flow.confirm()).toBe(true);
    const body = api.calls('adminPublishPattern')[0]?.body as { scheduledFor?: string };
    expect(body.scheduledFor).toMatch(/^2999-06-01T/u);
    expect(notify).toHaveBeenCalledWith('scheduled');
  });

  it('saves pending edits first and publishes the new revision', async () => {
    const pattern = samplePattern();
    const { flow, api, draft } = setup({
      pattern,
      routes: {
        adminUpdatePattern: (r) => ok(applyUpdate(pattern, r.body)),
      },
    });
    draft.form.summary = 'Edited just before publishing';
    await flow.show();
    expect(await flow.confirm()).toBe(true);
    expect(api.requests.map((r) => r.operationId)).toEqual([
      'adminValidateArticle',
      'adminUpdatePattern',
      'adminPublishPattern',
    ]);
  });

  it('hands a 409 to the conflict dialog and publishes nothing', async () => {
    const { flow, draft, notify } = setup({
      routes: {
        adminPublishPattern: () => apiError('revision_conflict'),
        adminGetPattern: () => ok(samplePattern()),
      },
    });
    await flow.show();
    expect(await flow.confirm()).toBe(false);
    expect(flow.open.value).toBe(false);
    expect(draft.saveState.value).toBe('conflict');
    expect(draft.conflictOpen.value).toBe(true);
    expect(notify).not.toHaveBeenCalled();
  });

  it('shows content_unsafe (for example unconfirmed licences) and keeps the dialog open', async () => {
    const { flow, notify } = setup({
      routes: { adminPublishPattern: () => apiError('content_unsafe') },
    });
    await flow.show();
    expect(await flow.confirm()).toBe(false);
    expect(flow.open.value).toBe(true);
    expect(flow.error.value?.code).toBe('content_unsafe');
    expect(flow.phase.value).toBe('ready');
    expect(notify).not.toHaveBeenCalled();
  });

  it('unpublishes back to a draft', async () => {
    const published = samplePattern({ status: 'published' });
    const { flow, notify, draft } = setup({
      pattern: published,
      routes: {
        adminUnpublishPattern: () => ok({ ...published, status: 'draft' }),
      },
    });
    expect(await flow.unpublish()).toBe(true);
    expect(draft.meta.value.status).toBe('draft');
    expect(notify).toHaveBeenCalledWith('unpublished');
  });
});
