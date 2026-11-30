import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { ApiClientError } from '@amigurumi/api-client';
import type { MediaAsset } from '@amigurumi/contracts';
import {
  createHarness,
  failure,
  ok,
  setViewport,
  settle,
  type Handlers,
} from '../../shared/testing/harness.ts';
import { clearToasts } from '../../shared/composables/useToast.ts';
import { useMediaEdit } from './composables/useMediaEdit.ts';
import { useMediaUpload, type UploadOptions } from './composables/useMediaUpload.ts';
import { errorForStatus, isAbort, putToMockStorage, putToStorage } from './storage.ts';
import {
  emptyMeta,
  fileProblem,
  licenceKey,
  metaToRequest,
  validateMeta,
  type MediaMeta,
} from './model.ts';
import LicenceBadge from './components/LicenceBadge.vue';
import MediaPage from './pages/MediaPage.vue';

const MEDIA_ID = '0198f0a0-0000-7000-8000-00000000d001';

function asset(overrides: Partial<MediaAsset> = {}): MediaAsset {
  return {
    id: MEDIA_ID,
    fileName: 'ellie.jpg',
    mimeType: 'image/jpeg',
    bytes: 108_000,
    width: 719,
    height: 813,
    variants: [{ width: 480, url: 'https://cdn.example.test/ellie-480.webp' }],
    altText: { en: 'Grey elephant' },
    license: { status: 'pending-confirmation', source: 'client blog', notes: null },
    usageCount: 0,
    uploadedByAdminId: '0198f0a0-0000-7000-8000-00000000a001',
    createdAt: '2026-11-29T10:00:00.000Z',
    ...overrides,
  };
}

const file = (name = 'a.jpg', type = 'image/jpeg', size = 2048) =>
  new File([new Uint8Array(size)], name, { type });

describe('media metadata model', () => {
  it('requires alt text in at least one language', () => {
    expect(validateMeta(emptyMeta())).toMatchObject({ alt: true });
    expect(validateMeta({ ...emptyMeta(), altEn: 'A bear' })).toEqual({});
    expect(validateMeta({ ...emptyMeta(), altAr: 'دب' })).toEqual({});
  });

  it('flags over-long alt text and licence source with the contract limits', () => {
    expect(validateMeta({ ...emptyMeta(), altEn: 'x'.repeat(301) })).toMatchObject({ altEn: true });
    expect(
      validateMeta({ ...emptyMeta(), altEn: 'ok', licenseSource: 'x'.repeat(201) }),
    ).toMatchObject({
      licenseSource: true,
    });
  });

  it('leaves empty alt texts and notes out of the request', () => {
    const meta: MediaMeta = { ...emptyMeta(), altAr: ' دب ', licenseSource: ' blog ' };
    expect(metaToRequest(meta)).toEqual({
      altText: { ar: 'دب' },
      licenseStatus: 'pending-confirmation',
      licenseSource: 'blog',
    });
  });

  it('rejects files that are not photos or are too big before any request', () => {
    expect(fileProblem({ type: 'application/pdf', size: 10 })).toBe('wrongType');
    expect(fileProblem({ type: 'image/png', size: 10 * 1024 * 1024 + 1 })).toBe('tooLarge');
    expect(fileProblem({ type: 'image/webp', size: 10 * 1024 * 1024 })).toBeNull();
  });

  it('maps licence statuses to message keys without hyphens', () => {
    expect(licenceKey('pending-confirmation')).toBe('pending');
    expect(licenceKey('licence-check')).toBe('check');
    expect(licenceKey('blocked')).toBe('blocked');
  });
});

function probe<T>(factory: () => T) {
  let value: T | undefined;
  const Probe = defineComponent({
    setup() {
      value = factory();
      return () => null;
    },
  });
  return {
    Probe,
    get: (): T => {
      if (value === undefined) throw new Error('composable not set up');
      return value;
    },
  };
}

describe('upload flow (3 steps, real PUT)', () => {
  afterEach(() => {
    clearToasts();
  });

  const target = {
    mediaId: MEDIA_ID,
    uploadUrl:
      'https://api.example.test/api/v1/admin/media/uploads/abc/content?expires=1&signature=ab',
    method: 'PUT',
    headers: { 'content-type': 'image/jpeg' },
    expiresAt: '2026-12-01T00:00:00.000Z',
  };

  function setup(handlers: Handlers, options: UploadOptions) {
    const h = createHarness({
      role: 'editor',
      handlers: {
        adminCreateMediaUpload: () => ok(target, 201),
        adminCompleteMediaUpload: () => ok(asset()),
        ...handlers,
      },
    });
    const p = probe(() => useMediaUpload(options));
    h.mountPage(p.Probe);
    return { h, flow: p.get() };
  }

  it('requests a target, PUTs the bytes, then completes with metadata', async () => {
    const uploader = vi.fn().mockResolvedValue(undefined);
    const { h, flow } = setup({}, { uploader });
    expect(flow.step.value).toBe('choose');

    const chosen = file('bear.jpg');
    flow.choose(chosen);
    expect(flow.file.value?.name).toBe('bear.jpg');
    expect(await flow.upload()).toBe(true);

    expect(flow.step.value).toBe('details');
    expect(flow.progress.value).toEqual({ requested: true, sent: true });
    expect(h.calls[0]?.body).toEqual({ fileName: 'bear.jpg', mimeType: 'image/jpeg', bytes: 2048 });
    // The bytes always go to the target the API returned, never skipped.
    expect(uploader).toHaveBeenCalledOnce();
    expect(uploader.mock.calls[0]?.[0]).toMatchObject({ uploadUrl: target.uploadUrl });
    expect(uploader.mock.calls[0]?.[1]).toBe(chosen);

    flow.setMeta({ ...emptyMeta(), altEn: 'A bear', licenseSource: 'client blog' });
    expect(await flow.finish()).toBe(true);
    const order = h.calls.map((c) => c.operationId);
    expect(order).toEqual(['adminCreateMediaUpload', 'adminCompleteMediaUpload']);
    const complete = h.calls.find((c) => c.operationId === 'adminCompleteMediaUpload');
    expect(complete?.params).toEqual({ id: MEDIA_ID });
    expect(complete?.body).toEqual({
      altText: { en: 'A bear' },
      licenseStatus: 'pending-confirmation',
      licenseSource: 'client blog',
    });
    expect(flow.step.value).toBe('done');
  });

  it('never completes the upload when the PUT failed', async () => {
    const uploader = vi.fn().mockRejectedValue(new ApiClientError({ code: 'network', status: 0 }));
    const { h, flow } = setup({}, { uploader });
    flow.choose(file());
    expect(await flow.upload()).toBe(false);
    expect(flow.step.value).toBe('choose');
    expect(flow.error.value).toBe(
      'The upload did not finish. Check your connection and try again.',
    );
    expect(h.calls.some((c) => c.operationId === 'adminCompleteMediaUpload')).toBe(false);
  });

  it.each([
    [403, 'The upload link expired or was refused. Try again to get a new one.'],
    [413, 'The server says the file is too large.'],
    [415, 'The server does not accept that file type.'],
    [422, 'The server could not verify the photo (type or dimensions). Try another file.'],
  ])('translates a %s from the storage PUT', async (status, message) => {
    const uploader = vi.fn().mockRejectedValue(errorForStatus(status));
    const { flow } = setup({}, { uploader });
    flow.choose(file());
    expect(await flow.upload()).toBe(false);
    expect(flow.error.value).toBe(message);
    expect(flow.file.value).not.toBeNull(); // so "Try again" is one click
  });

  it('asks for a fresh target when the person retries after an expired signature', async () => {
    const uploader = vi
      .fn()
      .mockRejectedValueOnce(errorForStatus(403))
      .mockResolvedValueOnce(undefined);
    const { h, flow } = setup({}, { uploader });
    flow.choose(file());
    expect(await flow.upload()).toBe(false);
    expect(await flow.upload()).toBe(true);
    const creates = h.calls.filter((c) => c.operationId === 'adminCreateMediaUpload');
    expect(creates).toHaveLength(2);
  });

  it('can be cancelled while the bytes are being sent', async () => {
    const uploader = vi.fn(
      (_target: unknown, _file: unknown, context?: { signal?: AbortSignal }) =>
        new Promise<void>((_resolve, reject) => {
          context?.signal?.addEventListener('abort', () => {
            reject(new DOMException('cancelled', 'AbortError'));
          });
        }),
    );
    const { h, flow } = setup({}, { uploader });
    flow.choose(file());
    const running = flow.upload();
    await settle();
    expect(flow.step.value).toBe('uploading');
    flow.cancel();
    expect(await running).toBe(false);
    expect(flow.step.value).toBe('choose');
    expect(flow.error.value).toBe('Upload cancelled.');
    expect(h.calls.some((c) => c.operationId === 'adminCompleteMediaUpload')).toBe(false);
  });

  it('refuses a wrong file type or an oversize file without calling the API', async () => {
    const { h, flow } = setup({}, { uploader: vi.fn() });
    flow.choose(file('x.pdf', 'application/pdf'));
    expect(flow.error.value).toBe('Only JPG, PNG or WebP photos are accepted.');
    expect(flow.file.value).toBeNull();
    flow.choose(file('huge.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1));
    expect(flow.error.value).toBe('That file is larger than 10 MB.');
    expect(await flow.upload()).toBe(false);
    expect(h.calls).toHaveLength(0);
  });

  it('returns to step 1 with a translated error when the server rejects the target request', async () => {
    const { flow } = setup(
      { adminCreateMediaUpload: () => failure('unsupported_media_type', 415) },
      { uploader: vi.fn() },
    );
    flow.choose(file());
    expect(await flow.upload()).toBe(false);
    expect(flow.error.value).toBe('The server does not accept that file type.');
    expect(flow.step.value).toBe('choose');
  });

  it('keeps the form and offers another file when verification (422) fails at step 3', async () => {
    const { flow } = setup(
      { adminCompleteMediaUpload: () => failure('content_unsafe', 422) },
      { uploader: vi.fn().mockResolvedValue(undefined) },
    );
    flow.choose(file());
    await flow.upload();
    flow.setMeta({ ...emptyMeta(), altEn: 'A bear' });
    expect(await flow.finish()).toBe(false);
    expect(flow.step.value).toBe('details');
    expect(flow.error.value).toContain('could not verify the photo');
    flow.chooseAnother();
    expect(flow.step.value).toBe('choose');
    expect(flow.meta.value.altEn).toBe('A bear');
  });

  it('does not finish without alt text', async () => {
    const { h, flow } = setup({}, { uploader: vi.fn().mockResolvedValue(undefined) });
    flow.choose(file());
    await flow.upload();
    expect(await flow.finish()).toBe(false);
    expect(flow.metaErrors.value.alt).toBe(true);
    expect(h.calls.some((c) => c.operationId === 'adminCompleteMediaUpload')).toBe(false);
  });
});

describe('putToStorage (the real PUT)', () => {
  const upload = {
    mediaId: MEDIA_ID,
    uploadUrl:
      'https://api.example.test/api/v1/admin/media/uploads/abc/content?expires=1&signature=ab',
    method: 'PUT' as const,
    headers: { 'content-type': 'image/png' },
  };

  it('sends the bytes with the returned headers and without credentials', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    const blob = file('a.png', 'image/png');
    await putToStorage(upload, blob, { fetchImpl });
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe(upload.uploadUrl);
    expect(init.method).toBe('PUT');
    expect(init.credentials).toBe('omit');
    expect(init.headers).toEqual({ 'content-type': 'image/png' });
    expect(init.body).toBe(blob);
  });

  it.each([
    [403, 'forbidden'],
    [413, 'payload_too_large'],
    [415, 'unsupported_media_type'],
  ])('turns a %s answer into a typed error', async (status, code) => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response('not json', { status }));
    await expect(putToStorage(upload, file(), { fetchImpl })).rejects.toMatchObject({
      status,
      code,
    });
  });

  it('reads the API error body when there is one', async () => {
    const body = { error: { code: 'forbidden', message: 'bad signature', requestId: 'r1' } };
    const fetchImpl = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify(body), { status: 403 }));
    await expect(putToStorage(upload, file(), { fetchImpl })).rejects.toMatchObject({
      status: 403,
      code: 'forbidden',
      requestId: 'r1',
    });
  });

  it('reports a failed connection as a network error', async () => {
    const fetchImpl = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await expect(putToStorage(upload, file(), { fetchImpl })).rejects.toMatchObject({
      code: 'network',
    });
  });

  it('reports an abort requested by the person as a cancellation', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn().mockImplementation(() => {
      controller.abort();
      return Promise.reject(new DOMException('aborted', 'AbortError'));
    });
    await expect(
      putToStorage(upload, file(), { fetchImpl, signal: controller.signal }),
    ).rejects.toSatisfy(isAbort);
  });
});

describe('editing and deleting a photo', () => {
  afterEach(() => {
    clearToasts();
  });

  it('answers delete-in-use (409) with an explanation and keeps the photo', async () => {
    const h = createHarness({
      role: 'editor',
      handlers: { adminDeleteMedia: () => failure('conflict', 409) },
    });
    const p = probe(() => useMediaEdit());
    h.mountPage(p.Probe);
    const edit = p.get();
    edit.requestDelete(asset({ usageCount: 3 }));
    expect(await edit.confirmDelete()).toBe(false);
    expect(edit.deleteError.value).toBe(
      'This photo is used in published content, so it cannot be deleted. Replace it there first.',
    );
    expect(edit.deleteTarget.value).not.toBeNull();
  });

  it('saves edited alt text and licence with PATCH semantics', async () => {
    let body: unknown;
    const h = createHarness({
      role: 'editor',
      handlers: {
        adminUpdateMedia: (request) => {
          body = request.body;
          return ok(asset());
        },
      },
    });
    const p = probe(() => useMediaEdit());
    h.mountPage(p.Probe);
    const edit = p.get();
    const saved = await edit.save(MEDIA_ID, {
      ...emptyMeta(),
      altEn: 'Grey elephant',
      licenseStatus: 'confirmed',
      licenseSource: 'written permission',
    });
    expect(saved).toBe(true);
    expect(body).toEqual({
      altText: { en: 'Grey elephant' },
      licenseStatus: 'confirmed',
      licenseSource: 'written permission',
    });
  });
});

describe('MediaPage', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  const library: Handlers = {
    adminListMedia: () =>
      ok({
        items: [
          asset(),
          asset({
            id: '0198f0a0-0000-7000-8000-00000000d002',
            fileName: 'bunny.jpg',
            license: { status: 'confirmed', source: 'permission', notes: null },
          }),
        ],
        page: 1,
        pageSize: 24,
        total: 2,
        hasMore: false,
      }),
  };

  it('shows licence badges with their meaning and a legend', async () => {
    const h = createHarness({ role: 'editor', handlers: library });
    const wrapper = h.mountPage(MediaPage);
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('Pending confirmation');
    const badge = wrapper.find('.tile .ag-badge');
    expect(badge.attributes('title')).toContain('Client-owned, no written confirmation yet');
    expect(wrapper.find('details').text()).toContain('Blocked');
    // Confirmed photos carry no warning badge on the tile.
    expect(wrapper.findAll('.tile__badge')).toHaveLength(1);
  });

  it('lets analysts browse but not upload or edit', async () => {
    const h = createHarness({ role: 'analyst', handlers: library });
    const wrapper = h.mountPage(MediaPage);
    await flushPromises();
    await settle();
    expect(wrapper.text()).not.toContain('Drag photos here to upload');
    await wrapper.find('.tile').trigger('click');
    await settle();
    expect(wrapper.text()).toContain('Only owners and editors can change photo details.');
    expect(wrapper.text()).not.toContain('Save changes');
  });
});

describe('MediaPage: unused filter and licence reminder', () => {
  beforeEach(() => {
    setViewport(true);
  });
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('asks for unused photos only and always shows the licence reminder', async () => {
    const h = createHarness({
      role: 'editor',
      handlers: {
        adminListMedia: () => ok({ items: [], page: 1, pageSize: 24, total: 0, hasMore: false }),
      },
    });
    const wrapper = h.mountPage(MediaPage);
    await flushPromises();
    await settle();
    expect(wrapper.text()).toContain('Only photos with a confirmed licence may ship.');
    expect(wrapper.text()).toContain('never confirmed');

    const usage = wrapper.findAll('select').find((s) => s.text().includes('Unused only'));
    await usage?.setValue('unused');
    await flushPromises();
    await settle();
    const last = h.calls.filter((c) => c.operationId === 'adminListMedia').at(-1);
    expect(last?.query).toMatchObject({ unused: 'true', page: 1 });
  });
});

describe('LicenceBadge', () => {
  it('shows a neutral "licence unknown" badge when the status is absent, never "confirmed"', () => {
    const h = createHarness({ role: 'editor' });
    const wrapper = mount(LicenceBadge, {
      props: { status: undefined },
      global: { plugins: h.plugins as never[] },
    });
    expect(wrapper.text()).toBe('Licence unknown');
    expect(wrapper.classes()).toContain('ag-badge--neutral');
    expect(wrapper.attributes('title')).toContain('Treat it as not confirmed');
  });

  it('shows the real status when there is one', () => {
    const h = createHarness({ role: 'editor' });
    const wrapper = mount(LicenceBadge, {
      props: { status: 'confirmed' },
      global: { plugins: h.plugins as never[] },
    });
    expect(wrapper.text()).toBe('Confirmed');
  });
});

describe('putToMockStorage (prototype mode)', () => {
  it('fails instead of pretending when the target was not issued by the mock backend', async () => {
    await expect(
      putToMockStorage(
        {
          mediaId: MEDIA_ID,
          uploadUrl: 'https://elsewhere.example.test/not-a-mock-upload',
          method: 'PUT',
          headers: {},
        },
        file(),
      ),
    ).rejects.toMatchObject({ code: 'unavailable', status: 503 });
  });
});
