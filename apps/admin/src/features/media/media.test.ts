import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineComponent } from 'vue';
import { flushPromises } from '@vue/test-utils';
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
import {
  emptyMeta,
  fileProblem,
  licenceKey,
  metaToRequest,
  validateMeta,
  type MediaMeta,
} from './model.ts';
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

describe('upload flow (3 steps)', () => {
  afterEach(() => {
    clearToasts();
  });

  function setup(handlers: Handlers, options: UploadOptions) {
    const h = createHarness({
      role: 'editor',
      handlers: {
        adminCreateMediaUpload: () =>
          ok(
            {
              mediaId: MEDIA_ID,
              uploadUrl: 'https://upload.example.test/put',
              method: 'PUT',
              headers: { 'content-type': 'image/jpeg' },
              expiresAt: '2026-12-01T00:00:00.000Z',
            },
            201,
          ),
        adminCompleteMediaUpload: () => ok(asset()),
        ...handlers,
      },
    });
    const p = probe(() => useMediaUpload(options));
    h.mountPage(p.Probe);
    return { h, flow: p.get() };
  }

  it('requests a target, simulates the PUT in prototype mode, then completes with metadata', async () => {
    const uploader = vi.fn();
    const { h, flow } = setup({}, { simulate: true, uploader });
    expect(flow.simulated).toBe(true);
    expect(flow.step.value).toBe('choose');

    flow.choose(file('bear.jpg'));
    expect(flow.file.value?.name).toBe('bear.jpg');
    expect(await flow.upload()).toBe(true);

    expect(flow.step.value).toBe('details');
    expect(flow.progress.value).toEqual({ requested: true, sent: true });
    expect(uploader).not.toHaveBeenCalled();
    expect(h.calls[0]?.body).toEqual({ fileName: 'bear.jpg', mimeType: 'image/jpeg', bytes: 2048 });

    flow.setMeta({ ...emptyMeta(), altEn: 'A bear', licenseSource: 'client blog' });
    expect(await flow.finish()).toBe(true);
    const complete = h.calls.find((c) => c.operationId === 'adminCompleteMediaUpload');
    expect(complete?.params).toEqual({ id: MEDIA_ID });
    expect(complete?.body).toEqual({
      altText: { en: 'A bear' },
      licenseStatus: 'pending-confirmation',
      licenseSource: 'client blog',
    });
    expect(flow.step.value).toBe('done');
  });

  it('uploads the bytes to the one-time URL when not simulating', async () => {
    const uploader = vi.fn().mockResolvedValue(undefined);
    const { flow } = setup({}, { simulate: false, uploader });
    const chosen = file('real.png', 'image/png');
    flow.choose(chosen);
    await flow.upload();
    expect(uploader).toHaveBeenCalledOnce();
    expect(uploader.mock.calls[0]?.[0]).toMatchObject({
      uploadUrl: 'https://upload.example.test/put',
    });
    expect(uploader.mock.calls[0]?.[1]).toBe(chosen);
    expect(flow.step.value).toBe('details');
  });

  it('refuses a wrong file type or an oversize file without calling the API', async () => {
    const { h, flow } = setup({}, { simulate: true });
    flow.choose(file('x.pdf', 'application/pdf'));
    expect(flow.error.value).toBe('Only JPG, PNG or WebP photos are accepted.');
    expect(flow.file.value).toBeNull();
    flow.choose(file('huge.jpg', 'image/jpeg', 10 * 1024 * 1024 + 1));
    expect(flow.error.value).toBe('That file is larger than 10 MB.');
    expect(await flow.upload()).toBe(false);
    expect(h.calls).toHaveLength(0);
  });

  it('returns to step 1 with a translated error when the server rejects the file', async () => {
    const { flow } = setup(
      { adminCreateMediaUpload: () => failure('unsupported_media_type', 415) },
      { simulate: true },
    );
    flow.choose(file());
    expect(await flow.upload()).toBe(false);
    expect(flow.error.value).toBe('That file type is not supported.');
    expect(flow.step.value).toBe('choose');
  });

  it('does not finish without alt text', async () => {
    const { h, flow } = setup({}, { simulate: true });
    flow.choose(file());
    await flow.upload();
    expect(await flow.finish()).toBe(false);
    expect(flow.metaErrors.value.alt).toBe(true);
    expect(h.calls.some((c) => c.operationId === 'adminCompleteMediaUpload')).toBe(false);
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
