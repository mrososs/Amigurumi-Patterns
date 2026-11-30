import { afterEach, describe, expect, it, vi } from 'vitest';
import type { JSONContent } from '@tiptap/core';
import { article as buildArticle, paragraph } from '@amigurumi/article-schema';
import type { AdminPattern, MediaAsset } from '@amigurumi/contracts';
import { ApiClientError } from '@amigurumi/api-client';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { apiError, createFakeApi, ok } from '../testing/fakeTransport.ts';
import {
  BLOCKED_ID,
  CHECK_ID,
  COVER_ID,
  IMAGE_ID,
  mediaAsset,
  mediaRef,
  samplePattern,
} from '../testing/fixtures.ts';
import {
  LICENCE_LOOKUP_MAX_PAGES,
  createMediaRegistry,
  lookupLicences,
} from './useMediaCatalog.ts';
import { usePatternDraft, type PatternDraft } from './usePatternDraft.ts';
import { usePublishFlow } from './usePublishFlow.ts';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
});

function pageOf(items: MediaAsset[], page: number, hasMore: boolean) {
  return ok({ items, page, pageSize: 100, total: items.length, hasMore });
}

const withImages = (...ids: string[]) =>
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

describe('licence of media delivered with the pattern', () => {
  it('uses MediaRef.licenseStatus and treats an absent status as unknown, never confirmed', () => {
    const registry = createMediaRegistry();
    registry.seed({
      [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed'),
      [IMAGE_ID]: mediaRef(IMAGE_ID), // older server: no licenseStatus
      [BLOCKED_ID]: mediaRef(BLOCKED_ID, 960, 720, 'blocked'),
    });
    expect(registry.licenses.value[COVER_ID]).toBe('confirmed');
    expect(registry.licenses.value[BLOCKED_ID]).toBe('blocked');
    expect(registry.licenses.value[IMAGE_ID]).toBeUndefined();
    expect(Object.keys(registry.refs.value)).toHaveLength(3);
  });

  it('lets a fresher library listing override what came with the pattern', () => {
    const registry = createMediaRegistry();
    registry.register([mediaAsset(COVER_ID, 'blocked')]);
    registry.seed({ [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed') });
    expect(registry.licenses.value[COVER_ID]).toBe('blocked');
  });
});

describe('licence lookup for ids the pattern did not bring', () => {
  it('asks nothing when every id is already known', async () => {
    const api = createFakeApi();
    const registry = createMediaRegistry();
    registry.licenses.value = { [COVER_ID]: 'confirmed' };
    const result = await lookupLicences(api.client, registry, [COVER_ID]);
    expect(result).toEqual({ unresolved: [], failed: false });
    expect(api.requests).toHaveLength(0);
  });

  it('pages through the library until every id is found, not only the first page', async () => {
    const api = createFakeApi({
      adminListMedia: (r) =>
        (r.query as { page: number }).page === 1
          ? pageOf([mediaAsset(COVER_ID)], 1, true)
          : pageOf([mediaAsset(IMAGE_ID, 'licence-check')], 2, false),
    });
    const registry = createMediaRegistry();
    const result = await lookupLicences(api.client, registry, [COVER_ID, IMAGE_ID]);
    expect(api.calls('adminListMedia')).toHaveLength(2);
    expect(result.unresolved).toEqual([]);
    expect(registry.licenses.value[IMAGE_ID]).toBe('licence-check');
  });

  it('is bounded: gives up after the page limit and leaves the id unknown', async () => {
    const api = createFakeApi({
      adminListMedia: (r) => pageOf([], (r.query as { page: number }).page, true),
    });
    const registry = createMediaRegistry();
    const result = await lookupLicences(api.client, registry, [IMAGE_ID]);
    expect(api.calls('adminListMedia')).toHaveLength(LICENCE_LOOKUP_MAX_PAGES);
    expect(result.unresolved).toEqual([IMAGE_ID]);
    expect(registry.licenses.value[IMAGE_ID]).toBeUndefined();
  });

  it('reports a failed lookup instead of pretending the licence is fine', async () => {
    const api = createFakeApi({
      adminListMedia: () => {
        throw new ApiClientError({ code: 'network', status: 0 });
      },
    });
    const registry = createMediaRegistry();
    const result = await lookupLicences(api.client, registry, [IMAGE_ID]);
    expect(result).toEqual({ unresolved: [IMAGE_ID], failed: true });
  });
});

function start(options: {
  article: ReturnType<typeof withImages>;
  media?: Record<string, ReturnType<typeof mediaRef>>;
  routes?: Parameters<typeof createFakeApi>[0];
  pattern?: Partial<AdminPattern>;
}) {
  const pattern = samplePattern({ article: options.article, ...options.pattern });
  const api = createFakeApi({
    adminValidateArticle: (r) =>
      ok({
        valid: true,
        errors: [],
        article: (r.body as { article: unknown }).article,
      }),
    adminPublishPattern: () => ok({ ...pattern, status: 'published' }),
    ...options.routes,
  });
  const registry = createMediaRegistry();
  registry.seed(options.media ?? { [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed') });
  const draft = usePatternDraft({
    client: api.client,
    pattern,
    autosaveDelay: 0,
    applyRemoteContent: () => undefined,
  });
  drafts.push(draft);
  const json = options.article.content as JSONContent;
  const candidate = editorJsonToArticle(json, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
  const flow = usePublishFlow({
    client: api.client,
    draft,
    getArticleJson: () => json,
    registry,
    notify: vi.fn(),
  });
  return { api, draft, flow, registry };
}

const level = (flow: ReturnType<typeof start>['flow'], id: string) =>
  flow.checklist.value.find((i) => i.id === id)?.level;

describe('publish checklist licence rules', () => {
  it('unknown licence (not on the pattern, not in the library) is a warning that needs the tick', async () => {
    const { flow, api } = start({
      article: withImages(IMAGE_ID),
      routes: { adminListMedia: () => pageOf([], 1, false) },
    });
    await flow.show();
    expect(api.calls('adminListMedia')).toHaveLength(1);
    expect(level(flow, 'licence')).toBe('warn');
    const item = flow.checklist.value.find((i) => i.id === 'licence');
    expect(item?.media).toEqual([{ id: IMAGE_ID, state: 'unknown' }]);
    expect(flow.licenceWarning.value).toBe(true);
    expect(flow.blocked.value).toBe(true);
    flow.licenceAck.value = true;
    expect(flow.blocked.value).toBe(false);
    expect(await flow.confirm()).toBe(true);
  });

  it('resolves a licence that is only on page 2 of the library before judging', async () => {
    const { flow } = start({
      article: withImages(IMAGE_ID),
      routes: {
        adminListMedia: (r) =>
          (r.query as { page: number }).page === 1
            ? pageOf([mediaAsset(COVER_ID)], 1, true)
            : pageOf([mediaAsset(IMAGE_ID, 'confirmed')], 2, false),
      },
    });
    await flow.show();
    expect(level(flow, 'licence')).toBe('pass');
    expect(flow.blocked.value).toBe(false);
  });

  it('blocked is an error that no tick can override', async () => {
    const { flow } = start({
      article: withImages(BLOCKED_ID),
      media: {
        [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed'),
        [BLOCKED_ID]: mediaRef(BLOCKED_ID, 960, 720, 'blocked'),
      },
    });
    await flow.show();
    expect(level(flow, 'blocked')).toBe('fail');
    flow.licenceAck.value = true;
    expect(flow.blocked.value).toBe(true);
    expect(await flow.confirm()).toBe(false);
  });

  it('licence-check and pending-confirmation are warnings; confirmed is ok without any tick', async () => {
    const warned = start({
      article: withImages(CHECK_ID),
      media: {
        [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'pending-confirmation'),
        [CHECK_ID]: mediaRef(CHECK_ID, 960, 720, 'licence-check'),
      },
    });
    await warned.flow.show();
    expect(level(warned.flow, 'licence')).toBe('warn');
    expect(warned.flow.checklist.value.find((i) => i.id === 'licence')?.count).toBe(2);
    expect(warned.flow.blocked.value).toBe(true);

    const fine = start({
      article: withImages(IMAGE_ID),
      media: {
        [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed'),
        [IMAGE_ID]: mediaRef(IMAGE_ID, 960, 720, 'confirmed'),
      },
    });
    await fine.flow.show();
    expect(level(fine.flow, 'licence')).toBe('pass');
    expect(fine.flow.blocked.value).toBe(false);
  });

  it('says so when the lookup fails and keeps the image unknown (warning), never confirmed', async () => {
    const { flow } = start({
      article: withImages(IMAGE_ID),
      routes: {
        adminListMedia: () => {
          throw new ApiClientError({ code: 'network', status: 0 });
        },
      },
    });
    await flow.show();
    expect(flow.lookup.value).toBe('failed');
    expect(level(flow, 'licence')).toBe('warn');
    expect(flow.blocked.value).toBe(true);
  });

  it('says so when the server check cannot run, and a retry runs it again', async () => {
    let attempts = 0;
    const { flow } = start({
      article: withImages(),
      routes: {
        adminValidateArticle: (r) => {
          attempts += 1;
          if (attempts === 1) throw new ApiClientError({ code: 'network', status: 0 });
          return ok({ valid: true, errors: [], article: (r.body as { article: unknown }).article });
        },
      },
    });
    await flow.show();
    expect(flow.serverFailed.value).toBe(true);
    expect(level(flow, 'server')).toBe('warn');
    await flow.recheck();
    expect(flow.serverFailed.value).toBe(false);
    expect(level(flow, 'server')).toBe('pass');
  });

  it('maps server validation errors to the block they belong to', async () => {
    const { flow, draft } = start({
      article: withImages(),
      routes: {
        adminValidateArticle: () =>
          ok({
            valid: false,
            errors: [{ path: 'content.content.0.attrs.id', message: 'Invalid block id' }],
            article: null,
          }),
      },
    });
    await flow.show();
    expect(level(flow, 'server')).toBe('fail');
    const issue = flow.server.value?.issues?.[0];
    expect(issue?.code).toBe('block_id');
    expect(issue?.blockId).toBe('b_intro___');
    expect(draft.articleCheck.value?.valid).toBe(true);
  });
});

describe('422 content_unsafe details', () => {
  it('keeps the dialog open with the media id and the reason from the server', async () => {
    const details = [
      { path: 'media', message: `${CHECK_ID} licence is licence-check` },
      { path: 'coverMediaId', message: 'A cover image is required' },
    ];
    const { flow } = start({
      article: withImages(CHECK_ID),
      media: {
        [COVER_ID]: mediaRef(COVER_ID, 960, 720, 'confirmed'),
        [CHECK_ID]: mediaRef(CHECK_ID, 960, 720, 'confirmed'),
      },
      routes: { adminPublishPattern: () => apiError('content_unsafe', details) },
    });
    await flow.show();
    expect(await flow.confirm()).toBe(false);
    expect(flow.open.value).toBe(true);
    expect(flow.error.value?.code).toBe('content_unsafe');
    expect(flow.error.value?.details).toEqual(details);
  });
});
