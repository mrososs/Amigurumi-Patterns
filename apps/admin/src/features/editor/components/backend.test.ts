import { afterEach, describe, expect, it } from 'vitest';
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { Editor } from '@tiptap/vue-3';
import { article as buildArticle, paragraph, text } from '@amigurumi/article-schema';
import type { AdminPattern } from '@amigurumi/contracts';
import { ApiClientError } from '@amigurumi/api-client';
import { createArticleExtensions } from '../extensions/createExtensions.ts';
import { createMediaRegistry } from '../composables/useMediaCatalog.ts';
import { usePatternDraft, type PatternDraft } from '../composables/usePatternDraft.ts';
import { usePublishFlow } from '../composables/usePublishFlow.ts';
import { checkArticle } from '../model/issues.ts';
import { withAdminUrls } from '../model/mediaMap.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import type { ReaderView } from '../model/readerView.ts';
import { apiError, createFakeApi, ok } from '../testing/fakeTransport.ts';
import {
  CHECK_ID,
  COVER_ID,
  IMAGE_ID,
  mediaAsset,
  mediaRef,
  samplePattern,
} from '../testing/fixtures.ts';
import { createI18n, mountWithContext } from '../testing/mount.ts';
import { settle } from '../testing/testEditor.ts';
import ArticleBody from './ArticleBody.vue';
import CoverHero from './CoverHero.vue';
import EditorHeader from './EditorHeader.vue';
import LifecycleDialog from './LifecycleDialog.vue';
import MediaPickerDialog from './MediaPickerDialog.vue';
import PublishDialog from './PublishDialog.vue';
import ReaderPreview from './ReaderPreview.vue';
import StatusBanners from './StatusBanners.vue';

const editors: Editor[] = [];
const drafts: PatternDraft[] = [];
const wrappers: VueWrapper[] = [];
afterEach(() => {
  wrappers.splice(0).forEach((w) => {
    w.unmount();
  });
  editors.splice(0).forEach((e) => {
    e.destroy();
  });
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
  document.body.innerHTML = '';
});

function draftFor(pattern: AdminPattern, api = createFakeApi()) {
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
  return { draft, api };
}

function track<T extends VueWrapper>(wrapper: T): T {
  wrappers.push(wrapper);
  return wrapper;
}

const button = (wrapper: Pick<VueWrapper, 'findAll'>, label: string) =>
  wrapper.findAll('button').find((b) => b.text().includes(label));

describe('publish dialog: licence acknowledgement and server details', () => {
  const imageArticle = buildArticle(
    [
      paragraph('intro', 'Intro'),
      { type: 'image', attrs: { id: 'b_image_0_xx', mediaId: CHECK_ID, alt: 'Photo' } },
    ],
    1,
  );

  function openDialog(routes: Parameters<typeof createFakeApi>[0] = {}) {
    const pattern = samplePattern({ article: imageArticle });
    const api = createFakeApi({
      adminValidateArticle: (r) =>
        ok({ valid: true, errors: [], article: (r.body as { article: unknown }).article }),
      adminPublishPattern: () => ok({ ...pattern, status: 'published' }),
      ...routes,
    });
    const { draft } = draftFor(pattern, api);
    const registry = createMediaRegistry();
    registry.register([mediaAsset(COVER_ID), mediaAsset(CHECK_ID, 'licence-check')]);
    const flow = usePublishFlow({
      client: api.client,
      draft,
      getArticleJson: () => pattern.article.content,
      registry,
      notify: () => undefined,
    });
    const wrapper = track(mountWithContext(PublishDialog, { flow }, { draft, registry }));
    return { wrapper, flow, api };
  }

  const publish = (wrapper: VueWrapper) => button(wrapper, 'Publish now');

  it('names the unconfirmed image and keeps Publish disabled until the box is ticked', async () => {
    const { wrapper, flow } = openDialog();
    await flow.show();
    await flushPromises();

    const licence = wrapper.get('li[data-check="licence"]');
    expect(licence.attributes('data-level')).toBe('warn');
    expect(licence.text()).toContain('0b04.jpg');
    expect(licence.text()).toContain('Licence check');
    expect(publish(wrapper)?.attributes('disabled')).toBeDefined();

    await wrapper.get('.ed-ack input').setValue(true);
    expect(publish(wrapper)?.attributes('disabled')).toBeUndefined();
  });

  it('does not offer a tick when nothing needs it', async () => {
    const pattern = samplePattern();
    const api = createFakeApi({
      adminValidateArticle: (r) =>
        ok({ valid: true, errors: [], article: (r.body as { article: unknown }).article }),
    });
    const { draft } = draftFor(pattern, api);
    const registry = createMediaRegistry();
    registry.register([mediaAsset(COVER_ID)]);
    const flow = usePublishFlow({
      client: api.client,
      draft,
      getArticleJson: () => pattern.article.content,
      registry,
      notify: () => undefined,
    });
    const wrapper = track(mountWithContext(PublishDialog, { flow }, { draft, registry }));
    await flow.show();
    await flushPromises();
    expect(wrapper.find('.ed-ack').exists()).toBe(false);
    expect(publish(wrapper)?.attributes('disabled')).toBeUndefined();
  });

  it('shows what the server refused: the image file and the reason, in words', async () => {
    const { wrapper, flow } = openDialog({
      adminPublishPattern: () =>
        apiError('content_unsafe', [
          { path: 'media', message: `${CHECK_ID} licence is licence-check` },
          { path: 'coverMediaId', message: 'A cover image is required' },
        ]),
    });
    await flow.show();
    await flushPromises();
    await wrapper.get('.ed-ack input').setValue(true);
    await publish(wrapper)?.trigger('click');
    await flushPromises();

    const error = wrapper.get('.ed-publish__error[role="alert"]');
    expect(error.text()).toContain('failed a safety check');
    expect(error.text()).toContain('0b04.jpg');
    expect(error.text()).toContain('Licence check');
    expect(error.text()).toContain('A cover image is required');
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true);
  });

  it('shows a translated network error with a Retry that tries again', async () => {
    let attempts = 0;
    const { wrapper, flow, api } = openDialog({
      adminPublishPattern: () => {
        attempts += 1;
        if (attempts === 1) throw new ApiClientError({ code: 'network', status: 0 });
        return ok({ ...samplePattern(), status: 'published' });
      },
    });
    await flow.show();
    await flushPromises();
    await wrapper.get('.ed-ack input').setValue(true);
    await publish(wrapper)?.trigger('click');
    await flushPromises();
    expect(wrapper.get('.ed-publish__error').text()).toContain('Could not reach the server.');

    await button(wrapper.get('.ed-publish__error'), 'Try again')?.trigger('click');
    await flushPromises();
    expect(api.calls('adminPublishPattern')).toHaveLength(2);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });
});

describe('archive: header, banner, confirmation and read-only editing', () => {
  const router = () =>
    createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/:p(.*)*', component: { render: () => null } }],
    });

  it('offers Archive for an editable pattern and Restore for an archived one', async () => {
    const live = draftFor(samplePattern({ status: 'published' })).draft;
    const header = track(
      mountWithContext(EditorHeader, { autosaveDelay: 0 }, { draft: live, plugins: [router()] }),
    );
    await flushPromises();
    expect(header.find('button[aria-label="More actions"]').exists()).toBe(true);
    expect(button(header, 'Restore to draft')).toBeUndefined();
    expect(button(header, 'Unpublish')).toBeDefined();

    const archived = draftFor(samplePattern({ status: 'archived' })).draft;
    const readOnly = track(
      mountWithContext(
        EditorHeader,
        { autosaveDelay: 0 },
        { draft: archived, plugins: [router()] },
      ),
    );
    await flushPromises();
    expect(readOnly.text()).toContain('Archived');
    expect(button(readOnly, 'Restore to draft')).toBeDefined();
    expect(button(readOnly, 'Save')).toBeUndefined();
    expect(button(readOnly, 'Publish')).toBeUndefined();
    expect(button(readOnly, 'Schedule')).toBeUndefined();
    expect(readOnly.find('button[aria-label="More actions"]').exists()).toBe(false);
  });

  it('says the pattern is read-only and offers Restore to editors only', async () => {
    const { draft } = draftFor(samplePattern({ status: 'archived' }));
    const forEditor = track(mountWithContext(StatusBanners, {}, { draft }));
    const banner = forEditor.get('[data-banner="archived"]');
    expect(banner.text()).toContain('archived');
    await button(forEditor, 'Restore to draft')?.trigger('click');
    expect(forEditor.findComponent(StatusBanners).emitted('restore')).toHaveLength(1);

    const analyst = track(mountWithContext(StatusBanners, {}, { draft, isEditor: false }));
    expect(analyst.find('[data-banner="archived"]').exists()).toBe(true);
    expect(button(analyst, 'Restore to draft')).toBeUndefined();
  });

  it('explains the effects before archiving, including that a live pattern disappears', () => {
    const wrapper = track(
      mount(LifecycleDialog, {
        props: { kind: 'archive', status: 'published', busy: false },
        global: {
          plugins: [createI18n('en')],
          stubs: { teleport: true },
        },
      }),
    );
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain('Archive this pattern?');
    expect(dialog.text()).toContain('no longer see it');
    expect(dialog.text()).toContain('disappears from the app');
    expect(dialog.text()).toContain('private notes');
    expect(dialog.text()).toContain('restore it to a draft');
  });

  it('does not claim a draft disappears, and the restore copy says it stays hidden', async () => {
    const draftDialog = track(
      mount(LifecycleDialog, {
        props: { kind: 'archive', status: 'draft', busy: false },
        global: { plugins: [createI18n('en')], stubs: { teleport: true } },
      }),
    );
    expect(draftDialog.find('[data-effect="live"]').exists()).toBe(false);
    await draftDialog.setProps({ kind: 'restore', status: 'archived' });
    expect(draftDialog.get('[role="alertdialog"]').text()).toContain('stays hidden from readers');
  });

  it('makes the editor read-only: no toolbar, not editable, until restored', async () => {
    const { draft } = draftFor(samplePattern({ status: 'archived' }));
    const editor = new Editor({ extensions: createArticleExtensions(), content: '<p>Text</p>' });
    editors.push(editor);
    const wrapper = track(mountWithContext(ArticleBody, { editor }, { draft }));
    await flushPromises();
    expect(editor.isEditable).toBe(false);
    expect(wrapper.find('[role="toolbar"]').exists()).toBe(false);

    const active = draftFor(samplePattern()).draft;
    const editable = new Editor({ extensions: createArticleExtensions(), content: '<p>Text</p>' });
    editors.push(editable);
    const editing = track(mountWithContext(ArticleBody, { editor: editable }, { draft: active }));
    await flushPromises();
    expect(editable.isEditable).toBe(true);
    expect(editing.find('[role="toolbar"]').exists()).toBe(true);
  });
});

describe('uploading from the picker', () => {
  it('offers "Upload new image" that opens the media library upload flow', async () => {
    const { draft } = draftFor(samplePattern());
    const api = createFakeApi({
      adminListMedia: () => ok({ items: [], page: 1, pageSize: 24, total: 0, hasMore: false }),
    });
    const wrapper = track(
      mountWithContext(
        MediaPickerDialog,
        { open: true, mode: 'image', locale: 'en', registry: createMediaRegistry() },
        { draft, client: api.client },
      ),
    );
    await flushPromises();
    await button(wrapper, 'Upload new image')?.trigger('click');
    await flushPromises();
    // The media library's own upload dialog (three steps) is shown on top of the picker.
    expect(wrapper.findAll('[role="dialog"]').length).toBeGreaterThanOrEqual(2);
    expect(wrapper.find('input[type="file"]').exists()).toBe(true);
  });
});

describe('save failure banner', () => {
  it('shows "not saved" with the translated reason and a Retry; clears when the retry works', async () => {
    let down = true;
    const stored = samplePattern();
    const api = createFakeApi({
      adminUpdatePattern: () => {
        if (down) throw new ApiClientError({ code: 'network', status: 0 });
        return ok(stored);
      },
    });
    const { draft } = draftFor(stored, api);
    const wrapper = track(mountWithContext(StatusBanners, {}, { draft }));
    expect(wrapper.find('[data-banner="save-failed"]').exists()).toBe(false);

    draft.form.summary = 'Edited';
    await draft.save('manual');
    await flushPromises();
    const banner = wrapper.get('[data-banner="save-failed"]');
    expect(banner.attributes('role')).toBe('alert');
    expect(banner.text()).toContain('Not saved');
    expect(banner.text()).toContain('Could not reach the server.');
    expect(banner.text()).toContain('still in the editor');

    await button(banner, 'Try again')?.trigger('click');
    expect(wrapper.findComponent(StatusBanners).emitted('retry')).toHaveLength(1);

    down = false;
    await draft.save('manual');
    await flushPromises();
    expect(wrapper.find('[data-banner="save-failed"]').exists()).toBe(false);
  });
});

describe('missing media shows a labelled placeholder, never a broken image', () => {
  function editorWithImage(mediaId: string, known: boolean) {
    const registry = createMediaRegistry();
    if (known) registry.seed({ [mediaId]: mediaRef(mediaId) });
    const editor = new Editor({
      extensions: createArticleExtensions({ getMedia: (id) => registry.refs.value[id] }),
      content: '<p>Intro</p>',
    });
    editors.push(editor);
    const { draft } = draftFor(samplePattern());
    const wrapper = track(mountWithContext(ArticleBody, { editor }, { draft, registry }));
    editor.commands.insertImage({ mediaId, alt: 'Finished doll' });
    return { editor, wrapper };
  }

  it('image block whose media is gone from the library', async () => {
    const { wrapper } = editorWithImage(IMAGE_ID, false);
    await settle();
    await flushPromises();
    const frame = wrapper.get('figure.ed-image');
    expect(frame.find('img').exists()).toBe(false);
    const missing = frame.get('.ed-image__missing');
    expect(missing.text()).toBe('Image not available');
    expect(missing.attributes('aria-label')).toBe('Finished doll');
  });

  it('image block whose file answers 404 (the img fails to load)', async () => {
    const { wrapper } = editorWithImage(IMAGE_ID, true);
    await settle();
    await flushPromises();
    const frame = wrapper.get('figure.ed-image');
    await frame.get('img').trigger('error');
    expect(frame.find('img').exists()).toBe(false);
    expect(frame.find('.ed-image__missing').exists()).toBe(true);
  });

  it('cover that cannot be read', async () => {
    const pattern = samplePattern();
    const { draft } = draftFor(pattern);
    const registry = createMediaRegistry();
    registry.seed({ [COVER_ID]: mediaRef(COVER_ID) });
    const wrapper = track(mountWithContext(CoverHero, {}, { draft, registry }));
    await wrapper.get('img.ed-cover__img').trigger('error');
    expect(wrapper.find('img.ed-cover__img').exists()).toBe(false);
    expect(wrapper.get('.ed-cover__missing').text()).toBe('Image not available');
  });

  it('cover with no licence on record is labelled unknown', () => {
    const { draft } = draftFor(samplePattern());
    const registry = createMediaRegistry();
    registry.seed({ [COVER_ID]: mediaRef(COVER_ID) });
    const wrapper = track(mountWithContext(CoverHero, {}, { draft, registry }));
    expect(wrapper.text()).toContain('Licence unknown');
  });

  it('preview: an image the media map does not know gets the shared labelled placeholder', () => {
    const article = buildArticle(
      [
        { type: 'image', attrs: { id: 'b_image_0_xx', mediaId: IMAGE_ID, alt: 'Finished doll' } },
        paragraph('x', [text('after')]),
      ],
      1,
    );
    const view: ReaderView = {
      title: 'T',
      summary: '',
      cover: null,
      categoryName: '',
      difficulty: 'easy',
      readingMinutes: 1,
      designer: { name: 'D', url: null },
      credits: [],
    };
    const wrapper = mount(ReaderPreview, {
      props: {
        article,
        view,
        media: {},
        settings: { theme: 'light', locale: 'en', fontSize: 19, lineSpacing: 'normal' },
      },
    });
    const missing = wrapper.get('.ag-figure__missing');
    expect(missing.attributes('aria-label')).toBe('Finished doll');
    expect(wrapper.find('img').exists()).toBe(false);
  });
});

describe('media served from the API origin', () => {
  const api = 'https://api.example.test/api/v1/media/abc?v=2';

  it('moves API media URLs onto the dashboard origin and leaves other URLs alone', () => {
    const map = withAdminUrls(
      {
        [IMAGE_ID]: {
          ...mediaRef(IMAGE_ID),
          variants: [
            { width: 480, url: api },
            { width: 960, url: 'https://photos.example/x.webp' },
          ],
        },
      },
      'https://admin.example.test',
    );
    const urls = map[IMAGE_ID]?.variants.map((v) => v.url);
    expect(urls).toEqual([
      'https://admin.example.test/api/v1/media/abc?v=2',
      'https://photos.example/x.webp',
    ]);
  });

  it('the preview renders the admin-origin URLs for the real article JSON', () => {
    const article = buildArticle(
      [{ type: 'image', attrs: { id: 'b_image_0_xx', mediaId: IMAGE_ID, alt: 'Photo' } }],
      1,
    );
    const media = withAdminUrls(
      { [IMAGE_ID]: { ...mediaRef(IMAGE_ID), variants: [{ width: 960, url: api }] } },
      'https://admin.example.test',
    );
    const wrapper = mount(ReaderPreview, {
      props: {
        article,
        view: {
          title: 'T',
          summary: '',
          cover: null,
          categoryName: '',
          difficulty: 'easy',
          readingMinutes: 1,
          designer: { name: 'D', url: null },
          credits: [],
        },
        media,
        settings: { theme: 'light', locale: 'en', fontSize: 19, lineSpacing: 'normal' },
      },
    });
    expect(wrapper.get('article img').attributes('src')).toBe(
      'https://admin.example.test/api/v1/media/abc?v=2',
    );
  });
});
