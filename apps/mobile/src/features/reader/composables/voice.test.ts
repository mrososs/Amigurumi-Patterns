import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref, shallowRef, type Ref } from 'vue';
import { article, blockId, heading, paragraph } from '@amigurumi/article-schema';
import { createTtsService } from '../../../native/tts.ts';
import { createFakeBackend, settle, type FakeBackend } from '../../../native/ttsFakes.ts';
import { createFakeApi, withApp, type Harness } from '../testing.ts';
import type { ReaderScroll } from './useReaderScroll.ts';
import { useVoiceFollow } from './useVoiceFollow.ts';
import { useVoiceReader, type VoiceReader } from './useVoiceReader.ts';

const doc = article([
  heading('intro', 2, 'Materials'),
  paragraph('p_one', 'Make a magic ring.'),
  paragraph('p_two', 'R2: inc in each st (12)'),
]);
const [introId, oneId, twoId] = [blockId('intro'), blockId('p_one'), blockId('p_two')];

let harness: Harness<unknown> | null = null;
afterEach(() => {
  harness?.unmount();
  harness = null;
  document.body.innerHTML = '';
});

function mountReader(lang: 'ar' | 'en' = 'en'): {
  voice: VoiceReader;
  fake: FakeBackend;
  locale: Ref<'ar' | 'en'>;
} {
  const fake = createFakeBackend();
  fake.check.value = { ok: true, langTag: lang === 'ar' ? 'ar-SA' : 'en-US' };
  const engine = createTtsService({ backend: fake.backend, storage: null, startTimeoutMs: 0 });
  const locale = ref<'ar' | 'en'>(lang);
  const articleRef = shallowRef<typeof doc | null>(doc);
  const api = createFakeApi(() => undefined);
  const h = withApp(() => useVoiceReader(articleRef, locale, { engine }), api.transport);
  harness = h;
  return { voice: h.result, fake, locale };
}

describe('useVoiceReader', () => {
  it('builds the paragraph queue from the article text blocks, in the pattern language', async () => {
    const { voice, fake } = mountReader('ar');
    expect(voice.state.value).toMatchObject({ count: 3, lang: 'ar', status: 'idle' });
    voice.start(oneId);
    await settle();
    expect(voice.sessionOpen.value).toBe(true);
    expect(fake.checked).toEqual(['ar']);
    expect(fake.last()).toMatchObject({ text: 'Make a magic ring.', langTag: 'ar-SA' });
    expect(voice.activeBlockId.value).toBe(oneId);
  });

  it('starts at the top without a block, toggles pause and play, and closes', async () => {
    const { voice, fake } = mountReader();
    voice.start(null);
    await settle();
    expect(fake.last().text).toBe('Materials');
    expect(voice.isPlaying.value).toBe(true);
    voice.toggle();
    expect(voice.state.value.status).toBe('paused');
    expect(voice.activeBlockId.value).toBe(introId);
    voice.toggle();
    await settle();
    expect(voice.state.value.status).toBe('playing');
    voice.close();
    expect(voice.sessionOpen.value).toBe(false);
    expect(voice.expanded.value).toBe(false);
    expect(voice.state.value.status).toBe('idle');
    expect(voice.activeBlockId.value).toBeNull();
  });

  it('opens the sheet that explains a missing voice, with the install action available', async () => {
    const { voice, fake } = mountReader('ar');
    fake.check.value = { ok: false, problem: 'missing-data' };
    voice.start(null);
    await settle();
    expect(voice.state.value).toMatchObject({ status: 'missing-voice', canInstallVoice: true });
    expect(voice.needsAttention.value).toBe(true);
    expect(voice.expanded.value).toBe(true);
    expect(await voice.installVoice()).toBe(true);
    expect(fake.calls).toContain('install');
    // Play on a missing voice is "check again"
    fake.check.value = { ok: true, langTag: 'ar' };
    voice.toggle();
    await settle();
    expect(voice.state.value.status).toBe('playing');
  });

  it('opens the sheet on an engine error and retries from there', async () => {
    const { voice, fake } = mountReader();
    fake.speakError.value = new Error('boom');
    voice.start(twoId);
    await settle();
    expect(voice.state.value).toMatchObject({ status: 'error', index: 2 });
    expect(voice.expanded.value).toBe(true);
    fake.speakError.value = null;
    voice.retry();
    await settle();
    expect(voice.state.value).toMatchObject({ status: 'playing', index: 2 });
  });

  it('reloads and stops listening when the article or the language changes', async () => {
    const { voice, locale } = mountReader('en');
    voice.start(null);
    await settle();
    locale.value = 'ar';
    await nextTick();
    expect(voice.sessionOpen.value).toBe(false);
    expect(voice.state.value).toMatchObject({ status: 'idle', lang: 'ar' });
  });

  it('releases the engine when the reader screen is destroyed', async () => {
    const { voice, fake } = mountReader();
    voice.start(null);
    await settle();
    harness?.unmount();
    harness = null;
    expect(fake.calls).toContain('dispose');
    expect(fake.listenerCount()).toBe(0);
  });
});

describe('useVoiceFollow', () => {
  function followRig() {
    const fake = createFakeBackend();
    const engine = createTtsService({ backend: fake.backend, storage: null, startTimeoutMs: 0 });
    const articleRef = shallowRef<typeof doc | null>(doc);
    const box = document.createElement('div');
    box.innerHTML =
      `<p data-block-id="${introId}">Materials</p>` +
      `<p data-block-id="${oneId}">Make a magic ring.</p>` +
      `<p data-block-id="${twoId}">R2: inc in each st (12)</p>`;
    document.body.append(box);
    const articleBox = ref<HTMLElement | null>(box);
    const scroller = ref<HTMLElement | null>(document.createElement('div'));
    const jumpToBlock = vi.fn(() => true);
    const scroll = { jumpToBlock } as unknown as ReaderScroll;
    const api = createFakeApi(() => undefined);
    const h = withApp(() => {
      const voice = useVoiceReader(articleRef, ref<'ar' | 'en'>('en'), { engine });
      return { voice, follow: useVoiceFollow(voice, articleRef, articleBox, scroller, scroll) };
    }, api.transport);
    harness = h;
    return { ...h.result, fake, box, jumpToBlock };
  }

  it('marks the paragraph being read, moves the mark on, and scrolls it into view', async () => {
    const { voice, fake, box, jumpToBlock } = followRig();
    const at = (id: string) => box.querySelector(`[data-block-id="${id}"]`);
    voice.start(oneId);
    await settle();
    await nextTick();
    expect(at(oneId)?.classList.contains('ag-speaking')).toBe(true);
    expect(jumpToBlock).toHaveBeenCalledWith(oneId, true);
    fake.emit.done(fake.last().id);
    await settle();
    await nextTick();
    expect(at(oneId)?.classList.contains('ag-speaking')).toBe(false);
    expect(at(twoId)?.classList.contains('ag-speaking')).toBe(true);
  });

  it('removes the mark when listening stops, and labels the paragraph for the player', async () => {
    const { voice, follow, box } = followRig();
    voice.start(twoId);
    await settle();
    await nextTick();
    expect(follow.voiceLabel.value).toBe('R2: inc in each st (12)');
    voice.close();
    await nextTick();
    expect(box.querySelector('.ag-speaking')).toBeNull();
  });

  it('exposes the spoken word only for the paragraph that is being read', async () => {
    const { voice, follow, fake } = followRig();
    voice.start(oneId);
    await settle();
    fake.emit.range(fake.last().id, 5, 12);
    expect(follow.spokenWord.value).toEqual({ start: 5, end: 12 });
    voice.close();
    await nextTick();
    expect(follow.spokenWord.value).toBeNull();
  });
});
