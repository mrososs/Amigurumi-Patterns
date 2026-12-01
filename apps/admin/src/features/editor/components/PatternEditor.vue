<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { useApiClient } from '@amigurumi/api-client';
import type { AdminPattern } from '@amigurumi/contracts';
import { useAdminPreferencesStore } from '../../../stores/preferences.ts';
import { useAdminSessionStore } from '../../../stores/session.ts';
import { provideEditorContext } from '../composables/context.ts';
import { useArticleEditor, type ArticleEditorHandle } from '../composables/useArticleEditor.ts';
import { useLeaveGuard } from '../composables/useLeaveGuard.ts';
import { createMediaRegistry, preloadMedia } from '../composables/useMediaCatalog.ts';
import { usePatternDraft, type SaveOutcome } from '../composables/usePatternDraft.ts';
import { usePublishFlow } from '../composables/usePublishFlow.ts';
import { useTaxonomy } from '../composables/useTaxonomy.ts';
import { useToasts } from '../composables/useToasts.ts';
import { blockSnippet } from '../model/blockText.ts';
import { withAdminUrls } from '../model/mediaMap.ts';
import { readerViewFromForm } from '../model/readerView.ts';
import ArticleBody from './ArticleBody.vue';
import ConflictDialog from './ConflictDialog.vue';
import CoverHero from './CoverHero.vue';
import EditorHeader from './EditorHeader.vue';
import EditorSidePanel, { type SideTab } from './EditorSidePanel.vue';
import LeaveDialog from './LeaveDialog.vue';
import LifecycleDialog from './LifecycleDialog.vue';
import MediaPickerDialog from './MediaPickerDialog.vue';
import PublishDialog from './PublishDialog.vue';
import StatusBanners from './StatusBanners.vue';
import ToastStack from './ToastStack.vue';
import ValidationSummary from './ValidationSummary.vue';

const props = defineProps<{ pattern: AdminPattern | null }>();
const emit = defineEmits<{ created: [id: string] }>();

const { t } = useI18n();
const router = useRouter();
const client = useApiClient();
const session = useAdminSessionStore();
const preferences = useAdminPreferencesStore();
const AUTOSAVE_MS = 2500;

// ── shared lookup data ────────────────────────────────────────────────
const registry = createMediaRegistry();
if (props.pattern) {
  registry.seed(props.pattern.media);
  if (props.pattern.cover) registry.seed({ [props.pattern.cover.id]: props.pattern.cover });
}
onMounted(() => void preloadMedia(client, registry));

const { categories, tags } = useTaxonomy();

// ── draft + editor ────────────────────────────────────────────────────
/** The draft and the editor need each other; this late-bound bridge breaks the cycle. */
const bridge: Pick<ArticleEditorHandle, 'flush' | 'setContent'> = {
  flush: () => undefined,
  setContent: () => undefined,
};

const draft = usePatternDraft({
  client,
  pattern: props.pattern,
  defaults: {
    locale: preferences.locale,
    designerName: session.admin?.displayName ?? '',
  },
  autosaveDelay: AUTOSAVE_MS,
  onStoredMedia: registry.seed,
  flushValidation: () => {
    bridge.flush();
  },
  applyRemoteContent: (pattern) => {
    bridge.setContent(pattern.article.content);
  },
});

const editorHandle = useArticleEditor({
  initialContent: props.pattern?.article.content ?? null,
  locale: toRef(draft.form, 'locale'),
  getMedia: (id) => registry.refs.value[id],
  placeholder: (locale) => t('adminEditor.body.placeholder', {}, { locale }),
  label: () => t('adminEditor.body.label'),
  onSignature: draft.setSignature,
  onValidated: draft.setCheck,
});
bridge.flush = editorHandle.flush;
bridge.setContent = editorHandle.setContent;
const { editor, json, check, lastValid } = editorHandle;
// A pending autosave must never fire after the author chose to leave (and discard).
onBeforeUnmount(() => {
  draft.dispose();
});

/** Archived patterns are read-only until restored; so is everyone whose role cannot edit. */
const canEdit = computed(() => session.canEdit && !draft.readOnly.value);
provideEditorContext({
  draft,
  registry,
  categories,
  tags,
  uiLocale: toRef(preferences, 'locale'),
  canEdit,
  isEditor: session.canEdit,
});

// ── toasts, publishing, leaving ───────────────────────────────────────
const toasts = useToasts();
const flow = usePublishFlow({
  client,
  draft,
  getArticleJson: () => json.value,
  registry,
  notify: (kind) => {
    toasts.push('success', `adminEditor.toast.${kind}`);
  },
  notifyError: (code) => {
    toasts.push('error', `errors.${code}`);
  },
});

let navigatingAfterCreate = false;
const leave = useLeaveGuard(() => !navigatingAfterCreate && draft.dirty.value);

async function onSave() {
  const wasNew = draft.isNew.value;
  const outcome = await draft.save('manual');
  if (outcome === 'saved') {
    toasts.push('success', 'adminEditor.toast.saved');
    const id = draft.patternId.value;
    if (wasNew && id) {
      navigatingAfterCreate = true;
      emit('created', id);
      await router.replace(`/patterns/${id}/edit`);
      navigatingAfterCreate = false;
    }
  } else if (outcome === 'blocked') toasts.push('error', 'adminEditor.toast.blocked');
  else if (outcome === 'error') toasts.push('error', 'adminEditor.toast.saveFailed');
}

/** "Keep mine" in the conflict dialog saved (or failed to save) the local edit: say so, as a manual save does. */
function onKept(outcome: SaveOutcome) {
  if (outcome === 'saved') toasts.push('success', 'adminEditor.toast.saved');
  else if (outcome === 'error') toasts.push('error', 'adminEditor.toast.saveFailed');
}

function openPublish(schedule: boolean) {
  flow.scheduleOn.value = schedule;
  void flow.show();
}

async function onUnpublish() {
  await flow.unpublish();
}

// ── archive / restore (confirmed in a dialog that explains the effects) ───
const lifecycleKind = ref<'archive' | 'restore' | null>(null);

async function confirmLifecycle() {
  const kind = lifecycleKind.value;
  if (!kind) return;
  const done = kind === 'archive' ? await flow.archive() : await flow.restore();
  if (done) lifecycleKind.value = null;
}

function gotoBlock(blockId: string) {
  flow.close();
  editorHandle.focusBlock(blockId);
}

// ── layout ────────────────────────────────────────────────────────────
const wide = typeof window !== 'undefined' && window.matchMedia?.('(min-width: 1280px)').matches;
const sideTab = ref<SideTab>(props.pattern && wide ? 'preview' : 'details');

const categoryName = computed(() => {
  const category = categories.value.find((c) => c.id === draft.form.categoryId);
  return category ? category.name[draft.form.locale] : '';
});
/** Delivery URLs of draft media only work through the admin origin (cookie), for the editor and the preview alike. */
const previewMedia = computed(() => withAdminUrls(registry.refs.value));
const previewView = computed(() =>
  readerViewFromForm({
    form: draft.form,
    article: lastValid.value,
    cover: draft.form.coverMediaId ? (previewMedia.value[draft.form.coverMediaId] ?? null) : null,
    categoryName: categoryName.value,
  }),
);
const issueCount = computed(
  () => (check.value.valid ? 0 : check.value.issues.length) + draft.serverIssues.value.length,
);
const describe = (blockId: string) => blockSnippet(json.value, blockId);

const coverOpen = ref(false);
function pickCover(asset: { id: string }) {
  draft.form.coverMediaId = asset.id;
  coverOpen.value = false;
}

const titleError = computed(() =>
  draft.showFormErrors.value && draft.formIssues.value.some((i) => i.field === 'title')
    ? t('adminEditor.errors.required')
    : null,
);
</script>

<template>
  <div class="ed-page">
    <EditorHeader
      :autosave-delay="AUTOSAVE_MS"
      :busy="flow.busy.value"
      @save="onSave"
      @publish="openPublish(false)"
      @schedule="openPublish(true)"
      @unpublish="onUnpublish"
      @archive="lifecycleKind = 'archive'"
      @restore="lifecycleKind = 'restore'"
      @resolve="draft.conflictOpen.value = true"
    />

    <div class="ed-page__grid">
      <main class="ed-main">
        <div class="ed-title">
          <input
            v-model="draft.form.title"
            class="ed-title__input"
            type="text"
            maxlength="160"
            dir="auto"
            :readonly="!canEdit"
            :aria-label="t('adminEditor.title.label')"
            :aria-invalid="titleError !== null"
            :placeholder="t('adminEditor.title.placeholder')"
          />
          <p v-if="titleError" class="ed-error" role="alert">{{ titleError }}</p>
        </div>
        <StatusBanners
          :busy="flow.busy.value"
          @retry="onSave"
          @restore="lifecycleKind = 'restore'"
        />
        <CoverHero @pick="coverOpen = true" />
        <ValidationSummary
          :check="check"
          :extra="draft.serverIssues.value"
          :describe="describe"
          @goto="editorHandle.focusBlock"
        />
        <ArticleBody :editor="editor" />
      </main>

      <EditorSidePanel
        v-model:tab="sideTab"
        :article="lastValid"
        :issue-count="issueCount"
        :view="previewView"
        :media="previewMedia"
        :locale="draft.form.locale"
      />
    </div>

    <MediaPickerDialog
      :open="coverOpen"
      mode="cover"
      :locale="draft.form.locale"
      :registry="registry"
      @close="coverOpen = false"
      @cover="pickCover"
    />
    <PublishDialog :flow="flow" @goto="gotoBlock" />
    <LifecycleDialog
      :kind="lifecycleKind"
      :status="draft.meta.value.status"
      :busy="flow.lifecycleBusy.value"
      @confirm="confirmLifecycle"
      @cancel="lifecycleKind = null"
    />
    <ConflictDialog @kept="onKept" />
    <LeaveDialog :open="leave.dialogOpen.value" @answer="leave.answer" />
    <ToastStack :toasts="toasts.toasts.value" @dismiss="toasts.dismiss" />
  </div>
</template>
