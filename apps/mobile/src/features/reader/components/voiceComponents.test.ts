import { mount } from '@vue/test-utils';
import { describe, expect, it } from 'vitest';
import { createPinia } from 'pinia';
import { createAppI18n } from '@amigurumi/localization';
import type { TtsState } from '../../../native/index.ts';
import MiniPlayer from './MiniPlayer.vue';
import VoiceSheet from './VoiceSheet.vue';

const base: TtsState = {
  status: 'playing',
  index: 1,
  count: 4,
  unitId: 'b_two00002',
  progress: 0.3,
  rate: 1.25,
  sleepRemainingMs: null,
  engine: 'android-native',
  audible: true,
  lang: 'en',
  langTag: 'en-US',
  canInstallVoice: true,
  voiceProblem: null,
  failure: null,
  range: null,
};

function sheet(state: Partial<TtsState>, voiceLocale: 'ar' | 'en' = 'en', ui: 'ar' | 'en' = 'en') {
  return mount(VoiceSheet, {
    props: {
      open: true,
      state: { ...base, ...state },
      label: 'R2: inc in each st',
      voiceLocale,
      locale: ui,
      clock: (ms: number) => `${ms}`,
    },
    global: {
      plugins: [createAppI18n(ui), createPinia()],
      stubs: { BottomSheet: { template: '<div><slot /></div>' } },
    },
  });
}

function mini(state: Partial<TtsState>, ui: 'ar' | 'en' = 'en') {
  return mount(MiniPlayer, {
    props: { state: { ...base, ...state }, label: 'R2', locale: ui },
    global: { plugins: [createAppI18n(ui)] },
  });
}

describe('voice sheet: honest engine line', () => {
  it('the Android voice is not labelled a preview and the old "simulated" notice is gone', () => {
    const wrapper = sheet({});
    const note = wrapper.get('[role="note"]');
    expect(note.text()).toContain('Android voice');
    expect(note.attributes('data-engine')).toBe('android-native');
    expect(wrapper.text()).not.toContain('Prototype');
    expect(wrapper.text()).not.toContain('simulated');
  });

  it('the browser voice is labelled a preview, not the Android voice', () => {
    const wrapper = sheet({ engine: 'web-speech', canInstallVoice: false });
    expect(wrapper.get('[role="note"]').text()).toContain('Browser voice (preview)');
    expect(wrapper.get('[role="note"]').text()).toContain('not the Android app voice');
  });

  it('the silent simulation says it makes no sound', () => {
    const wrapper = sheet({ engine: 'simulation', audible: false, canInstallVoice: false });
    expect(wrapper.get('[role="note"]').text()).toContain('no sound');
    expect(wrapper.get('[role="note"]').text()).toContain('Prototype');
  });

  it('shows the verified voice tag next to the language, and the Arabic digits note only for Arabic', () => {
    const arabic = sheet({ lang: 'ar', langTag: 'ar-SA' }, 'ar');
    expect(arabic.text()).toContain('ar-SA');
    expect(arabic.text()).toContain('Western digits');
    expect(sheet({}).text()).not.toContain('Western digits');
  });
});

describe('voice sheet: controls', () => {
  it('offers previous, repeat, play and next, and no 15-second skips', async () => {
    const wrapper = sheet({ status: 'paused' });
    const labels = wrapper.findAll('button.ag-voice__btn').map((b) => b.attributes('aria-label'));
    expect(labels).toEqual([
      'Previous paragraph',
      'Repeat this paragraph',
      'Play',
      'Next paragraph',
    ]);
    const buttons = wrapper.findAll('button.ag-voice__btn');
    await buttons[0]?.trigger('click');
    await buttons[1]?.trigger('click');
    await buttons[2]?.trigger('click');
    await buttons[3]?.trigger('click');
    expect(wrapper.emitted('previous')).toHaveLength(1);
    expect(wrapper.emitted('repeat')).toHaveLength(1);
    expect(wrapper.emitted('toggle')).toHaveLength(1);
    expect(wrapper.emitted('next')).toHaveLength(1);
  });

  it('shows Pause while playing and speeds from 0.75 to 2', async () => {
    const wrapper = sheet({});
    expect(wrapper.get('button.is-main').attributes('aria-label')).toBe('Pause');
    const chips = wrapper.findAll('button.ag-voice__chip[role="radio"]');
    const rates = chips.map((c) => c.text()).filter((t) => t.endsWith('×'));
    expect(rates).toEqual(['0.75×', '1×', '1.25×', '1.5×', '1.75×', '2×']);
    await chips.find((c) => c.text() === '1.75×')?.trigger('click');
    expect(wrapper.emitted('rate')?.[0]).toEqual([1.75]);
    expect(chips.find((c) => c.text() === '1.25×')?.attributes('aria-checked')).toBe('true');
  });

  it('jumps to a paragraph from the progress control', async () => {
    const wrapper = sheet({});
    const range = wrapper.get('input[type="range"]');
    expect(range.attributes('max')).toBe('3');
    await range.setValue('3');
    expect(wrapper.emitted('seek')?.[0]).toEqual([3]);
  });

  it('keeps the sleep timer', async () => {
    const wrapper = sheet({ sleepRemainingMs: 120_000 });
    expect(wrapper.text()).toContain('Stops in');
    const off = wrapper.findAll('button.ag-voice__chip').find((c) => c.text() === 'Off');
    await off?.trigger('click');
    expect(wrapper.emitted('sleep')?.[0]).toEqual([null]);
  });
});

describe('voice sheet: missing voice and errors', () => {
  it('a missing Arabic voice is explained in the UI language with an install action and a re-check', async () => {
    const wrapper = sheet(
      {
        status: 'missing-voice',
        voiceProblem: 'missing-data',
        lang: 'ar',
        langTag: null,
      },
      'ar',
    );
    const alert = wrapper.get('[role="alert"]');
    expect(alert.text()).toContain('The العربية voice is not installed');
    expect(alert.text()).toContain('Nothing will be read in another language');
    const [install, recheck] = alert.findAll('button');
    expect(install?.text()).toBe('Install voice data');
    await install?.trigger('click');
    await recheck?.trigger('click');
    expect(wrapper.emitted('install')).toHaveLength(1);
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('says the same in Arabic when the app language is Arabic', () => {
    const wrapper = sheet(
      { status: 'missing-voice', voiceProblem: 'missing-data', lang: 'ar', langTag: null },
      'ar',
      'ar',
    );
    expect(wrapper.get('[role="alert"]').text()).toContain('غير مثبّت');
    expect(wrapper.get('[role="alert"]').text()).toContain('تثبيت بيانات الصوت');
  });

  it('distinguishes an unsupported language and a missing engine', () => {
    expect(
      sheet({ status: 'missing-voice', voiceProblem: 'not-supported' })
        .get('[role="alert"]')
        .text(),
    ).toContain('cannot read English');
    expect(
      sheet({ status: 'missing-voice', voiceProblem: 'no-engine' }).get('[role="alert"]').text(),
    ).toContain('No voice engine found');
  });

  it('the web preview has no installer: it says how to get a voice instead', () => {
    const wrapper = sheet({
      status: 'missing-voice',
      voiceProblem: 'missing-data',
      engine: 'web-speech',
      canInstallVoice: false,
    });
    const alert = wrapper.get('[role="alert"]');
    expect(alert.text()).toContain('system or browser settings');
    expect(alert.findAll('button').map((b) => b.text())).toEqual(['Check again']);
  });

  it('tells the reader when the settings could not be opened', () => {
    const wrapper = sheet({
      status: 'missing-voice',
      voiceProblem: 'missing-data',
      failure: 'install-failed',
    });
    expect(wrapper.get('[role="alert"]').text()).toContain('Could not open the voice settings');
  });

  it('an engine error offers Retry', async () => {
    const wrapper = sheet({ status: 'error', failure: 'network' });
    const alert = wrapper.get('[role="alert"]');
    expect(alert.text()).toContain('The voice stopped');
    expect(alert.text()).toContain('internet connection');
    await alert.get('button').trigger('click');
    expect(wrapper.emitted('retry')).toHaveLength(1);
  });

  it('shows no alert while listening normally', () => {
    expect(sheet({}).find('[role="alert"]').exists()).toBe(false);
  });
});

describe('mini player', () => {
  it('names the engine that is speaking', () => {
    expect(mini({}).text()).toContain('Listening · 1.25× · Android voice');
    expect(mini({ engine: 'web-speech' }).text()).toContain('Browser voice (preview)');
    expect(mini({ engine: 'simulation', audible: false }).text()).toContain('Simulated, no sound');
  });

  it('says plainly when the voice is missing or stopped, and when it is paused', () => {
    expect(mini({ status: 'missing-voice' }).text()).toContain('Voice not available');
    expect(mini({ status: 'error' }).text()).toContain('Voice stopped');
    expect(mini({ status: 'paused' }).text()).toContain('Paused');
    expect(mini({ status: 'loading' }).text()).toContain('Preparing the voice');
  });

  it('toggles from the play button and opens the sheet from the body; progress follows the article', async () => {
    const wrapper = mini({ progress: 0.5 });
    expect(wrapper.get('[role="progressbar"]').attributes('aria-valuenow')).toBe('50');
    await wrapper.get('button.ag-mini__play').trigger('click');
    await wrapper.get('button.ag-mini__body').trigger('click');
    expect(wrapper.emitted('toggle')).toHaveLength(1);
    expect(wrapper.emitted('expand')).toHaveLength(1);
  });

  it('is localised in Arabic', () => {
    expect(mini({}, 'ar').text()).toContain('صوت أندرويد');
  });
});
