<script setup lang="ts">
import { computed, nextTick, onMounted, ref, shallowRef, watch } from 'vue';
import {
  IonContent,
  IonPage,
  IonToast,
  onIonViewDidEnter,
  onIonViewDidLeave,
  onIonViewWillEnter,
  onIonViewWillLeave,
  useIonRouter,
} from '@ionic/vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { ArticleRenderer } from '@amigurumi/article-renderer';
import { extractToc } from '@amigurumi/article-schema';
import type { ReadingSettings } from '@amigurumi/design-tokens';
import { AgButton, StatePanel } from '@amigurumi/ui';
import { usePreferencesStore } from '../../../stores/preferences.ts';
import { useSessionStore } from '../../../stores/session.ts';
import { useArticleSearch } from '../composables/useArticleSearch.ts';
import { useAnnotationActions } from '../composables/useAnnotationActions.ts';
import { useAnnotations } from '../composables/useAnnotations.ts';
import { useContentProtection, useGatedArticle } from '../composables/useContentProtection.ts';
import { usePageProtectionScope } from '../composables/usePageProtectionScope.ts';
import { useLocaleFormat } from '../composables/useLocaleFormat.ts';
import { usePatternArticle } from '../composables/usePatternArticle.ts';
import { useArticleClipboardGuard } from '../composables/useArticleClipboardGuard.ts';
import { useReaderFavorite } from '../composables/useReaderFavorite.ts';
import { useReattach } from '../composables/useReattach.ts';
import { useReaderScroll } from '../composables/useReaderScroll.ts';
import { useReaderTarget } from '../composables/useReaderTarget.ts';
import { useReadingPreferencesSync } from '../composables/useReadingPreferencesSync.ts';
import { useReadingProgress } from '../composables/useReadingProgress.ts';
import { useSelectionToolbar } from '../composables/useSelectionToolbar.ts';
import { useToast } from '../composables/useToast.ts';
import { useViewportSize } from '../composables/useViewportSize.ts';
import { useVoiceFollow } from '../composables/useVoiceFollow.ts';
import { useVoiceReader } from '../composables/useVoiceReader.ts';
import { useWriteQueue } from '../composables/useWriteQueue.ts';
import { copyText } from '../lib/clipboard.ts';
import { readerCssVars } from '../lib/reading.ts';
import { errorKey, writeErrorKey } from '../lib/writeErrors.ts';
import { isApiClientError } from '@amigurumi/api-client';
import AppearanceSheet from '../components/AppearanceSheet.vue';
import MiniPlayer from '../components/MiniPlayer.vue';
import NoteEditorSheet from '../components/NoteEditorSheet.vue';
import ProtectionNotice from '../components/ProtectionNotice.vue';
import ProtectionPending from '../components/ProtectionPending.vue';
import ReaderFooter from '../components/ReaderFooter.vue';
import ReaderHero from '../components/ReaderHero.vue';
import ReaderSkeleton from '../components/ReaderSkeleton.vue';
import ReaderStatusBars from '../components/ReaderStatusBars.vue';
import ReaderUnavailable from '../components/ReaderUnavailable.vue';
import ReaderTopBar from '../components/ReaderTopBar.vue';
import SelectionToolbar from '../components/SelectionToolbar.vue';
import TocSheet from '../components/TocSheet.vue';
import VoiceSheet from '../components/VoiceSheet.vue';
import '../reader.css';

const { t } = useI18n();
const route = useRoute();
const router = useRouter();
const ionRouter = useIonRouter();
const session = useSessionStore();
const preferences = usePreferencesStore();
const fmt = useLocaleFormat();
const viewport = useViewportSize();
const toast = useToast();

// The route object can briefly describe another page while this one is cached in the stack: only accept real ids.
const patternId = ref(String(route.params.id ?? ''));
watch(
  () => route.params.id,
  (id) => {
    if (typeof id === 'string' && id) patternId.value = id;
  },
);
const signedIn = computed(() => session.isSignedIn);

const {
  query,
  pattern,
  article: loadedArticle,
  state: loadState,
  requestedAt,
} = usePatternArticle(patternId);

// Content protection. ALL patterns are protected: the backend `protected` flag is not used for this decision. The article
// is withheld (skeleton, or an error with Retry) until native screenshot protection is confirmed; nothing derived from the
// article (contents, search, voice, annotations) exists before that either.
usePageProtectionScope('reader');
const { gate, notice } = useContentProtection();
const { article, state } = useGatedArticle(loadedArticle, loadState, gate);
const protectedPattern = ref(true);
const loadErrorBody = computed(() =>
  isApiClientError(query.error.value) && query.error.value.code === 'rate_limited'
    ? t('reader.states.rateLimited')
    : t('reader.states.loadErrorBody'),
);
const locale = computed(() => pattern.value?.locale ?? preferences.locale);
const cssVars = computed(() => readerCssVars(preferences.reading, locale.value));
const toc = computed(() => (article.value ? extractToc(article.value) : []));
const calloutLabels = computed(() => ({
  important: t('reader.callout.important'),
  tip: t('reader.callout.tip'),
  warning: t('reader.callout.warning'),
}));

// Scrolling: ion-content owns the scroller; the article box owns the rendered blocks.
const content = ref<InstanceType<typeof IonContent> | null>(null);
const scroller = shallowRef<HTMLElement | null>(null);
const articleBox = ref<HTMLElement | null>(null);
async function grabScroller(): Promise<void> {
  scroller.value = (await content.value?.$el.getScrollElement()) ?? scroller.value;
}
onMounted(grabScroller);
onIonViewDidEnter(grabScroller);
useArticleClipboardGuard(articleBox);
const scroll = useReaderScroll(scroller, articleBox);
const ready = computed(() => state.value === 'ready' && scroller.value !== null);

// Highlights and notes (declared first: the deep link may point at a note that moved after an edit).
const annotations = useAnnotations(patternId, article, signedIn);
const { target } = useReaderTarget(
  computed(() => route.query),
  ready,
  scroll,
  articleBox,
  (id) => annotations.find(id)?.location ?? null,
);
const progress = useReadingProgress({
  patternId,
  article,
  signedIn,
  scroll,
  ready,
  deepLinked: computed(() => target.value !== null),
});
const favorite = useReaderFavorite(patternId, signedIn, pattern, requestedAt);
const search = useArticleSearch(article, articleBox, scroll);

// Writes that failed on the network wait here (in memory only) and are retried; the reader sees and can retry them.
const writeQueue = useWriteQueue();
const retrying = ref(false);
async function retryWrites(): Promise<void> {
  retrying.value = true;
  const left = await writeQueue.retryNow();
  retrying.value = false;
  if (left > 0) toast.show(t('reader.sync.stillFailing'), 'error');
  else toast.show(t('reader.sync.saved'));
}
const reattach = useReattach({ patternId, route, router, find: (id) => annotations.find(id) });
const prefsSync = useReadingPreferencesSync();

const selectionTool = useSelectionToolbar(articleBox, article);
const actions = useAnnotationActions({
  annotations,
  selection: selectionTool.active,
  clearSelection: selectionTool.clear,
  signedIn,
  protectedPattern,
  root: articleBox,
  copyText,
  reattachId: reattach.id,
  notify: (key) => {
    toast.show(t(key === 'copied' ? 'reader.selection.copied' : `reader.toast.${key}`));
  },
  notifyFailure: (failure) => {
    if (failure.queued) toast.show(t('reader.sync.willRetry'));
    else toast.show(t(writeErrorKey(failure.error)), 'error');
  },
});
async function attachHere(): Promise<void> {
  if (await actions.attachHere()) reattach.finish();
}
const notesCount = computed(() =>
  signedIn.value && !annotations.isLoading.value
    ? annotations.resolved.value.entries.filter((e) => e.kind === 'note').length
    : null,
);

// Voice reader: Android text-to-speech in the app, a labelled browser preview on the web (see native/tts.ts).
const voice = useVoiceReader(article, locale);
const { voiceLabel } = useVoiceFollow(voice, article, articleBox, scroller, scroll);

// Sheets.
const sheet = ref<'toc' | 'appearance' | null>(null);
async function chooseHit(index: number): Promise<void> {
  sheet.value = null;
  await nextTick();
  if (!search.choose(index)) search.clearMarks();
}
function jumpToHeading(id: string): void {
  sheet.value = null;
  void nextTick(() => scroll.jumpToBlock(id, true));
}
function changeAppearance(patch: Partial<ReadingSettings>): void {
  if (patch.theme) preferences.setTheme(patch.theme);
  if (patch.fontSize) preferences.setFontSize(patch.fontSize);
  if (patch.lineSpacing) preferences.setLineSpacing(patch.lineSpacing);
}
function closeAppearance(): void {
  sheet.value = null;
  prefsSync.flush();
}
function onArticleClick(event: MouseEvent): void {
  const target = event.target;
  if (!(target instanceof Element) || !target.closest('mark.ag-annotation')) actions.closeTapped();
}
function onScroll(): void {
  scroll.onScroll();
  selectionTool.refreshRect();
  actions.refreshTapped();
}

// Page lifecycle: flush what must not be lost, and let the one-time notice appear again on the next visit. (The `reader`
// protection scope is released in `ionViewDidLeave`, after the page stopped being visible: see usePageProtectionScope.)
onIonViewWillEnter(() => {
  notice.startVisit();
});
onIonViewWillLeave(() => {
  progress.flush();
  prefsSync.flush();
  voice.close(); // leaving the reader stops the voice (a stack page stays mounted, so unmount is not enough)
});
onIonViewDidLeave(() => {
  notice.endVisit();
});

function goBack(): void {
  if (ionRouter.canGoBack()) ionRouter.back();
  else ionRouter.navigate('/tabs/home', 'root', 'replace');
}
function goNotes(): void {
  sheet.value = null;
  ionRouter.push(`/pattern/${patternId.value}/notes`);
}
function signIn(): void {
  ionRouter.push(`/auth/login?redirect=${encodeURIComponent(route.fullPath)}`);
}
async function toggleSaved(): Promise<void> {
  if (!signedIn.value) {
    toast.show(t('reader.toast.signInFirst'));
    return;
  }
  const result = await favorite.toggle();
  if (!result.ok) toast.show(t(errorKey(result.error)), 'error');
  else
    toast.show(t(result.favorite ? 'reader.toast.favoriteAdded' : 'reader.toast.favoriteRemoved'));
}
async function removeSaved(): Promise<void> {
  const result = await favorite.toggle();
  if (!result.ok) toast.show(t(errorKey(result.error)), 'error');
  else toast.show(t('reader.states.removedFromLibrary'));
}
async function setCompleted(done: boolean): Promise<void> {
  const result = await progress.setCompleted(done);
  if (!result.ok) toast.show(t(errorKey(result.error)), 'error');
  else toast.show(t(done ? 'reader.toast.completed' : 'reader.toast.completionUndone'));
}
</script>

<template>
  <ion-page>
    <ReaderTopBar
      :title="pattern?.title ?? ''"
      :percent-label="fmt.percent(scroll.ratio.value)"
      :ratio="scroll.ratio.value"
      :show-title="scroll.pastHero.value"
      :saved="favorite.saved.value"
      :listening="voice.sessionOpen.value"
      @back="goBack"
      @save="toggleSaved"
      @listen="voice.start(scroll.topBlockId.value)"
      @appearance="sheet = 'appearance'"
      @contents="sheet = 'toc'"
    />

    <ReaderStatusBars
      :unsaved="writeQueue.pending.value"
      :retrying="retrying"
      :progress-load-failed="progress.progressLoadFailed.value"
      :reattach="reattach.banner.value"
      :locale="fmt.locale.value"
      @retry="retryWrites"
      @retry-progress="progress.retryProgress()"
      @cancel-reattach="reattach.finish()"
    />

    <ion-content
      ref="content"
      class="ag-reader-content"
      :scroll-events="true"
      @ion-scroll="onScroll"
    >
      <ReaderSkeleton v-if="state === 'loading'" />

      <ProtectionPending
        v-else-if="state === 'protection-pending' || state === 'protection-failed'"
        :blocked="state === 'protection-failed'"
        @retry="gate.retry()"
      />

      <StatePanel
        v-else-if="state === 'unavailable'"
        :title="t('reader.states.unavailableTitle')"
        :body="t('reader.states.unavailableBody')"
      >
        <AgButton variant="secondary" @click="goBack">{{ t('actions.back') }}</AgButton>
      </StatePanel>

      <ReaderUnavailable
        v-else-if="state === 'not-found'"
        :signed-in="signedIn"
        :saved="favorite.saved.value"
        @back="goBack"
        @notes="goNotes"
        @remove-saved="removeSaved"
      />

      <StatePanel
        v-else-if="state === 'error'"
        :title="t('state.errorTitle')"
        :body="loadErrorBody"
      >
        <AgButton @click="query.refetch()">{{ t('actions.retry') }}</AgButton>
      </StatePanel>

      <div
        v-else-if="pattern && article"
        class="ag-reader"
        :style="cssVars"
        :data-locale="pattern.locale"
        :lang="pattern.locale"
        :dir="pattern.locale === 'ar' ? 'rtl' : 'ltr'"
      >
        <ReaderHero :pattern="pattern" />
        <ProtectionNotice
          v-if="notice.visible.value"
          :mode="gate.enforced.value ? 'native' : 'web'"
        />
        <div ref="articleBox" class="ag-reader__article is-protected" @click="onArticleClick">
          <ArticleRenderer
            :article="article"
            :locale="pattern.locale"
            :media="pattern.media"
            :annotations="annotations.resolved.value.rendered"
            :labels="calloutLabels"
            @annotation-click="actions.onAnnotationClick"
          />
        </div>
        <ReaderFooter
          :pattern="pattern"
          :signed-in="signedIn"
          :completed="progress.isCompleted.value"
          :completing="false"
          :notes-count="notesCount"
          :reserve-for-player="voice.sessionOpen.value"
          @complete="setCompleted(true)"
          @undo="setCompleted(false)"
          @notes="goNotes"
          @sign-in="signIn"
        />
      </div>
    </ion-content>

    <MiniPlayer
      v-if="voice.sessionOpen.value"
      :state="voice.state.value"
      :label="voiceLabel"
      :locale="fmt.locale.value"
      @toggle="voice.toggle"
      @expand="voice.expanded.value = true"
    />

    <SelectionToolbar
      :rect="actions.toolbar.value?.rect ?? null"
      :mode="actions.toolbar.value?.mode ?? 'new'"
      :color="actions.color.value"
      :protected-pattern="protectedPattern"
      :signed-in="signedIn"
      :rtl="fmt.locale.value === 'ar'"
      :viewport="viewport"
      @update:color="actions.changeColor"
      @highlight="actions.highlight"
      @note="actions.addNote"
      @copy="actions.copy"
      @attach="attachHere"
      @remove="actions.removeTapped"
      @done="actions.dismiss"
    />

    <TocSheet
      :open="sheet === 'toc'"
      :entries="toc"
      :current-id="scroll.currentHeadingId.value"
      :ratio="scroll.ratio.value"
      :locale="fmt.locale.value"
      :notes-count="notesCount"
      :hits="search.hits.value"
      :total-hits="search.result.value.total"
      @select="jumpToHeading"
      @notes="goNotes"
      @search="search.setQuery"
      @select-hit="chooseHit"
      @close="sheet = null"
    />
    <AppearanceSheet
      :open="sheet === 'appearance'"
      :settings="preferences.reading"
      :pattern-locale="locale"
      :ui-locale="fmt.locale.value"
      :signed-in="signedIn"
      :sync="prefsSync.state.value"
      @retry="prefsSync.retry()"
      @change="changeAppearance"
      @close="closeAppearance"
    />
    <NoteEditorSheet
      :open="actions.noteSheet.open"
      :mode="actions.noteSheet.mode"
      :quote="actions.noteSheet.anchor?.quote ?? ''"
      :initial-body="actions.noteSheet.body"
      :initial-color="actions.noteSheet.color"
      :locale="fmt.locale.value"
      :saving="actions.noteSheet.saving"
      @save="actions.saveNote"
      @delete="actions.deleteNote"
      @close="actions.closeNote"
    />
    <VoiceSheet
      :open="voice.expanded.value"
      :state="voice.state.value"
      :label="voiceLabel"
      :voice-locale="locale"
      :locale="fmt.locale.value"
      :clock="fmt.clock"
      @toggle="voice.toggle"
      @previous="voice.previous()"
      @next="voice.next()"
      @repeat="voice.repeat()"
      @seek="voice.engine.seekToUnit($event)"
      @rate="voice.engine.setRate($event)"
      @sleep="voice.engine.setSleepTimer($event)"
      @retry="voice.retry()"
      @install="voice.installVoice()"
      @stop="voice.close"
      @close="voice.expanded.value = false"
    />

    <ion-toast
      :is-open="toast.open.value"
      :message="toast.message.value"
      :duration="2400"
      position="bottom"
      :color="toast.tone.value === 'error' ? 'danger' : undefined"
      @did-dismiss="toast.open.value = false"
    />
  </ion-page>
</template>

<style scoped>
.ag-reader-content {
  --background: var(--ag-bg);
}
.ag-reader {
  font-family: var(--ag-font-ui);
}
.ag-reader__article {
  padding-block-start: var(--ag-space-5);
}
</style>
