import { afterEach, describe, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import {
  article as buildArticle,
  paragraph,
  type ArticleDocument,
} from '@amigurumi/article-schema';
import type { AdminPattern } from '@amigurumi/contracts';
import { usePatternDraft, type PatternDraft } from '../composables/usePatternDraft.ts';
import { usePublishFlow } from '../composables/usePublishFlow.ts';
import { checkArticle } from '../model/issues.ts';
import { editorJsonToArticle } from '../model/toArticle.ts';
import { apiError, applyUpdate, createFakeApi, ok } from '../testing/fakeTransport.ts';
import { COVER_ID, registryWith, samplePattern } from '../testing/fixtures.ts';
import { mountWithContext } from '../testing/mount.ts';
import ConflictDialog from './ConflictDialog.vue';
import PublishDialog from './PublishDialog.vue';

const drafts: PatternDraft[] = [];
afterEach(() => {
  drafts.splice(0).forEach((d) => {
    d.dispose();
  });
  document.body.innerHTML = '';
});

function report(draft: PatternDraft, doc: ArticleDocument) {
  const candidate = editorJsonToArticle(doc.content, 1);
  draft.setSignature(JSON.stringify(candidate.content));
  draft.setCheck(checkArticle(candidate));
}

function startDraft(api: ReturnType<typeof createFakeApi>, pattern: AdminPattern, apply = vi.fn()) {
  const draft = usePatternDraft({
    client: api.client,
    pattern,
    autosaveDelay: 0,
    applyRemoteContent: apply,
  });
  drafts.push(draft);
  report(draft, pattern.article);
  return draft;
}

describe('revision conflict dialog', () => {
  const stored = samplePattern();
  const theirs = samplePattern({
    title: 'Edited by someone else',
    article: buildArticle([paragraph('theirs', 'Their text')], 4),
  });

  async function openConflict() {
    const apply = vi.fn();
    const api = createFakeApi({
      adminUpdatePattern: (r) =>
        (r.body as { expectedRevision: number }).expectedRevision === 4
          ? ok(applyUpdate(theirs, r.body))
          : apiError('revision_conflict'),
      adminGetPattern: () => ok(theirs),
    });
    const draft = startDraft(api, stored, apply);
    report(draft, buildArticle([...stored.article.content.content, paragraph('mine', 'Mine')], 1));
    await draft.save('manual');
    const wrapper = mountWithContext(ConflictDialog, {}, { draft });
    await flushPromises();
    return { api, draft, apply, wrapper };
  }

  it('appears on 409, explains the choice and shows the stored version', async () => {
    const { wrapper, draft } = await openConflict();
    const dialog = wrapper.get('[role="alertdialog"]');
    expect(dialog.text()).toContain('Someone else changed this pattern');
    expect(dialog.text()).toContain('Edited by someone else');
    expect(dialog.text()).toContain('Nothing was overwritten');
    // Not dismissable by Escape or backdrop; "decide later" is an explicit button.
    await dialog.trigger('keydown', { key: 'Escape' });
    expect(draft.conflictOpen.value).toBe(true);
  });

  it('"Reload theirs" discards my edit and loads the stored version without writing', async () => {
    const { wrapper, api, apply, draft } = await openConflict();
    const reload = wrapper.findAll('button').find((b) => b.text() === 'Reload theirs');
    await reload?.trigger('click');
    await flushPromises();
    expect(apply).toHaveBeenCalledWith(theirs);
    expect(draft.form.title).toBe('Edited by someone else');
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
  });

  it('"Keep mine" saves on top of their revision only after being chosen', async () => {
    const { wrapper, api, draft } = await openConflict();
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
    const keep = wrapper.findAll('button').find((b) => b.text() === 'Keep mine');
    await keep?.trigger('click');
    await flushPromises();
    expect(api.calls('adminUpdatePattern')).toHaveLength(2);
    const body = api.calls('adminUpdatePattern')[1]?.body as { expectedRevision: number };
    expect(body.expectedRevision).toBe(4);
    expect(draft.saveState.value).toBe('saved');
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    // the editor learns the outcome, so it can confirm the save like a manual one
    expect(wrapper.findComponent(ConflictDialog).emitted('kept')).toEqual([['saved']]);
  });

  it('can be postponed without choosing', async () => {
    const { wrapper, draft, api } = await openConflict();
    const later = wrapper.findAll('button').find((b) => b.text() === 'Decide later');
    await later?.trigger('click');
    expect(wrapper.find('[role="alertdialog"]').exists()).toBe(false);
    expect(draft.saveState.value).toBe('conflict');
    expect(api.calls('adminUpdatePattern')).toHaveLength(1);
  });
});

describe('publish dialog', () => {
  function open(prepare: (draft: PatternDraft) => void = () => undefined) {
    const pattern = samplePattern();
    const api = createFakeApi({
      adminValidateArticle: (r) =>
        ok({ valid: true, errors: [], article: (r.body as { article: ArticleDocument }).article }),
      adminPublishPattern: () => ok({ ...pattern, status: 'published' }),
    });
    const draft = startDraft(api, pattern);
    prepare(draft);
    const flow = usePublishFlow({
      client: api.client,
      draft,
      getArticleJson: () => pattern.article.content,
      registry: registryWith({ [COVER_ID]: 'confirmed' }),
      notify: vi.fn(),
    });
    const wrapper = mountWithContext(PublishDialog, { flow }, { draft });
    return { wrapper, flow, api };
  }

  const confirmButton = (wrapper: ReturnType<typeof open>['wrapper']) =>
    wrapper.findAll('button').find((b) => b.text().startsWith('Publish now'));

  it('lists the checklist and enables publishing when nothing blocks', async () => {
    const { wrapper, flow } = open();
    await flow.show();
    await flushPromises();
    const items = wrapper
      .findAll('li[data-check]')
      .map((li) => `${li.attributes('data-check')}:${li.attributes('data-level')}`);
    expect(items).toContain('cover:pass');
    expect(items).toContain('article:pass');
    expect(items).toContain('server:pass');
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeUndefined();
    expect(wrapper.text()).toContain('Prototype');
  });

  it('disables publishing and says what to fix when an error blocks it', async () => {
    const { wrapper, flow } = open((draft) => {
      draft.form.coverMediaId = null;
    });
    await flow.show();
    await flushPromises();
    expect(wrapper.get('li[data-check="cover"]').attributes('data-level')).toBe('fail');
    expect(wrapper.get('li[data-check="cover"]').text()).toContain('Add a cover image');
    expect(confirmButton(wrapper)?.attributes('disabled')).toBeDefined();
  });

  it('publishes from the dialog and closes it', async () => {
    const { wrapper, flow, api } = open();
    await flow.show();
    await flushPromises();
    await confirmButton(wrapper)?.trigger('click');
    await flushPromises();
    expect(api.calls('adminPublishPattern')).toHaveLength(1);
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false);
  });
});
