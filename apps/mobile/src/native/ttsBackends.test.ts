import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  LANGUAGE_TAGS,
  createNativeBackend,
  createSimulationBackend,
  createWebSpeechBackend,
  wordEnd,
  type WebSpeechApi,
} from './ttsBackends.ts';
import { createTts } from './tts.ts';
import { parseNativeEvent, parseNativeStatus } from './ttsPlugin.ts';
import { createFakeNativePlugin, nativeStatus, settle } from './ttsFakes.ts';
import { BackendError, type TtsBackendListener } from './ttsTypes.ts';

function listener() {
  const events: string[] = [];
  const l: TtsBackendListener = {
    onStart: (id) => events.push(`start:${id}`),
    onRange: (id, s, e) => events.push(`range:${id}:${s}-${e}`),
    onDone: (id) => events.push(`done:${id}`),
    onError: (id, kind) => events.push(`error:${id}:${kind}`),
    onInterrupted: (reason) => events.push(`interrupted:${reason}`),
  };
  return { l, events };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('language selection', () => {
  it('maps the pattern language to a voice tag with a fallback', () => {
    expect(LANGUAGE_TAGS.ar).toEqual(['ar-SA', 'ar']);
    expect(LANGUAGE_TAGS.en).toEqual(['en-US', 'en']);
  });

  it('Android: Arabic asks the engine for ar-SA first, then ar, and never for English', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('ar-SA', nativeStatus('missingData'));
    fake.status.set('ar', nativeStatus('available'));
    const backend = createNativeBackend(fake.plugin);
    expect(await backend.checkVoice('ar')).toEqual({ ok: true, langTag: 'ar' });
    expect(fake.calls.filter((c) => c.startsWith('getStatus'))).toEqual([
      'getStatus:ar-SA',
      'getStatus:ar',
    ]);
  });

  it('Android: English prefers en-US', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('en-US', nativeStatus('available'));
    const backend = createNativeBackend(fake.plugin);
    expect(await backend.checkVoice('en')).toEqual({ ok: true, langTag: 'en-US' });
    expect(fake.calls.filter((c) => c.startsWith('getStatus'))).toEqual(['getStatus:en-US']);
  });

  it('Android: a device with English voices only reports Arabic as missing, it does not fall back to English', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('ar-SA', nativeStatus('missingData'));
    fake.status.set('ar', nativeStatus('notSupported'));
    fake.status.set('en-US', nativeStatus('available'));
    const backend = createNativeBackend(fake.plugin);
    expect(await backend.checkVoice('ar')).toEqual({ ok: false, problem: 'missing-data' });
    expect(fake.calls.filter((c) => c.startsWith('getStatus:en'))).toEqual([]);
  });

  it('Android: unsupported everywhere is "not-supported"; no engine is "no-engine"', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('ar-SA', nativeStatus('notSupported'));
    fake.status.set('ar', nativeStatus('notSupported'));
    const backend = createNativeBackend(fake.plugin);
    expect(await backend.checkVoice('ar')).toEqual({ ok: false, problem: 'not-supported' });
    fake.status.set('ar-SA', { engineReady: false });
    expect(await backend.checkVoice('ar')).toEqual({ ok: false, problem: 'no-engine' });
    fake.status.set('ar-SA', undefined); // a malformed answer is "no engine", not a crash
    expect(await backend.checkVoice('ar')).toEqual({ ok: false, problem: 'no-engine' });
  });
});

describe('Android backend (fake Capacitor bridge)', () => {
  it('speaks with the verified voice, rate and optional offset', async () => {
    const fake = createFakeNativePlugin();
    const backend = createNativeBackend(fake.plugin);
    await backend.speak({ id: '1:b', text: 'hello', langTag: 'en-US', rate: 1.25 });
    await backend.speak({ id: '2:b', text: 'hello', langTag: 'en-US', rate: 1, startOffset: 3 });
    expect(fake.speaks).toEqual([
      { id: '1:b', text: 'hello', lang: 'en-US', rate: 1.25 },
      { id: '2:b', text: 'hello', lang: 'en-US', rate: 1, startOffset: 3 },
    ]);
  });

  it('maps the plugin rejection codes', async () => {
    const fake = createFakeNativePlugin();
    const backend = createNativeBackend(fake.plugin);
    const req = { id: '1:b', text: 'x', langTag: 'ar-SA', rate: 1 };
    const kind = async (code: string): Promise<string> => {
      fake.speakRejection.code = code;
      try {
        await backend.speak(req);
        return 'none';
      } catch (error) {
        return error instanceof BackendError ? error.kind : 'other';
      }
    };
    expect(await kind('MISSING_DATA')).toBe('missing-data');
    expect(await kind('NOT_SUPPORTED')).toBe('not-supported');
    expect(await kind('AUDIO_FOCUS_DENIED')).toBe('audio-focus');
    expect(await kind('SOMETHING_ELSE')).toBe('engine');
  });

  it('turns bridge events into engine events, with Android error codes mapped, and ignores malformed ones', async () => {
    const fake = createFakeNativePlugin();
    const backend = createNativeBackend(fake.plugin);
    const { l, events } = listener();
    backend.listen(l);
    await backend.checkVoice('en'); // attaches the bridge listeners
    fake.emit('ttsStart', { id: 'a' });
    fake.emit('ttsRange', { id: 'a', start: 4, end: 9 });
    fake.emit('ttsRange', { id: 'a', start: 9, end: 4 }); // malformed
    fake.emit('ttsRange', { id: 'a' }); // malformed
    fake.emit('ttsDone', { id: 'a' });
    fake.emit('ttsError', { id: 'a', code: -9 });
    fake.emit('ttsError', { id: 'a', code: -6 });
    fake.emit('ttsError', { id: 'a', code: -3 });
    fake.emit('ttsInterrupted', { id: 'a', reason: 'noisy', offset: 3 });
    fake.emit('ttsInterrupted', { id: 'a', reason: 'whatever', offset: 3 });
    fake.emit('ttsStart', 'nonsense');
    expect(events).toEqual([
      'start:a',
      'range:a:4-9',
      'done:a',
      'error:a:missing-data',
      'error:a:network',
      'error:a:engine',
      'interrupted:noisy',
    ]);
  });

  it('pause, resume, rate and the voice-data installer go to the plugin', async () => {
    const fake = createFakeNativePlugin();
    const backend = createNativeBackend(fake.plugin);
    await backend.pause();
    expect(await backend.resume()).toBe(true);
    fake.resumeAnswer.value = { resumed: false };
    expect(await backend.resume()).toBe(false);
    fake.resumeAnswer.value = 'garbage';
    expect(await backend.resume()).toBe(false);
    await backend.setRate(1.5);
    await backend.stop();
    expect(await backend.openInstallData()).toBe(true);
    fake.installRejects.value = true;
    expect(await backend.openInstallData()).toBe(false);
    expect(fake.calls).toEqual([
      'pause',
      'resume',
      'resume',
      'resume',
      'setRate:1.5',
      'stop',
      'openInstallData',
      'openInstallData',
    ]);
  });

  it('removes the bridge listeners on dispose', async () => {
    const fake = createFakeNativePlugin();
    const backend = createNativeBackend(fake.plugin);
    await backend.checkVoice('en');
    backend.dispose();
    await settle();
    expect(fake.removed.sort()).toEqual(
      ['ttsDone', 'ttsError', 'ttsInterrupted', 'ttsRange', 'ttsStart'].sort(),
    );
  });
});

describe('plugin payload parsing', () => {
  it('only trusts a well-formed status', () => {
    expect(parseNativeStatus(null, 'ar').engineReady).toBe(false);
    expect(parseNativeStatus({ engineReady: false }, 'ar').engineReady).toBe(false);
    const ok = parseNativeStatus(
      nativeStatus('available', {
        voices: [
          { name: 'ar-x-1', lang: 'ar-SA', quality: 400, networkRequired: false, installed: true },
          7,
        ],
      }),
      'ar-SA',
    );
    expect(ok).toMatchObject({ engineReady: true, availability: 'available', rangeEvents: true });
    expect(ok.voices).toHaveLength(1);
    expect(parseNativeStatus({ engineReady: true, availability: 'weird' }, 'ar').availability).toBe(
      'notSupported',
    );
  });

  it('validates events', () => {
    expect(parseNativeEvent('ttsDone', { id: '' })).toBeNull();
    expect(parseNativeEvent('ttsDone', { id: 'x' })).toEqual({ id: 'x' });
    expect(parseNativeEvent('ttsRange', { id: 'x', start: -1, end: 2 })).toBeNull();
    expect(parseNativeEvent('ttsError', { id: 'x' })).toEqual({ id: 'x', code: -1 });
  });
});

describe('browser voice backend', () => {
  function fakeSynth(
    voices: { lang: string; name: string }[] = [{ lang: 'en-US', name: 'English' }],
  ) {
    const spoken: {
      text: string;
      options: { lang: string; rate: number; voiceName: string | null };
    }[] = [];
    let handlers: Parameters<WebSpeechApi['speak']>[2] | null = null;
    let cancels = 0;
    let voiceListener: (() => void) | null = null;
    const api: WebSpeechApi = {
      voices: () => voices,
      onVoicesChanged(cb) {
        voiceListener = cb;
        return () => {
          voiceListener = null;
        };
      },
      speak(text, options, h) {
        spoken.push({ text, options });
        handlers = h;
      },
      cancel() {
        cancels += 1;
      },
    };
    return {
      api,
      spoken,
      cancels: () => cancels,
      handlers: () => {
        if (!handlers) throw new Error('nothing spoken');
        return handlers;
      },
      setVoices(next: { lang: string; name: string }[]) {
        voices = next;
        voiceListener?.();
      },
    };
  }

  it('is labelled web-speech, audible, with no installer', () => {
    const backend = createWebSpeechBackend(fakeSynth().api);
    expect(backend).toMatchObject({ engine: 'web-speech', audible: true, canInstallVoice: false });
  });

  it('finds a voice for the language and reports a missing one instead of using another language', async () => {
    const synth = fakeSynth([
      { lang: 'en_US', name: 'English' },
      { lang: 'ar-EG', name: 'Arabic (Egypt)' },
    ]);
    const backend = createWebSpeechBackend(synth.api);
    expect(await backend.checkVoice('ar')).toEqual({ ok: true, langTag: 'ar-EG' });
    expect(await backend.checkVoice('en')).toEqual({ ok: true, langTag: 'en-US' });
    const englishOnly = createWebSpeechBackend(fakeSynth().api);
    expect(await englishOnly.checkVoice('ar')).toEqual({ ok: false, problem: 'missing-data' });
  });

  it('waits briefly for the browser to load its voices, then gives up with "no engine"', async () => {
    const synth = fakeSynth([]);
    const backend = createWebSpeechBackend(synth.api, { voiceWaitMs: 1000 });
    const pending = backend.checkVoice('en');
    synth.setVoices([{ lang: 'en-GB', name: 'British' }]);
    expect(await pending).toEqual({ ok: true, langTag: 'en-GB' });
    const none = createWebSpeechBackend(fakeSynth([]).api, { voiceWaitMs: 1000 });
    const waiting = none.checkVoice('en');
    vi.advanceTimersByTime(1001);
    expect(await waiting).toEqual({ ok: false, problem: 'no-engine' });
  });

  it('maps word boundaries to offsets of the paragraph text, and continues from the last word after a pause', async () => {
    const synth = fakeSynth();
    const backend = createWebSpeechBackend(synth.api);
    const { l, events } = listener();
    backend.listen(l);
    await backend.checkVoice('en');
    await backend.speak({ id: 's1', text: 'one two three', langTag: 'en-US', rate: 1.5 });
    expect(synth.spoken[0]).toEqual({
      text: 'one two three',
      options: { lang: 'en-US', rate: 1.5, voiceName: 'English' },
    });
    synth.handlers().start();
    synth.handlers().boundary(0, 3);
    synth.handlers().boundary(4, null); // no length: the word end is found in the text
    await backend.pause();
    expect(await backend.resume()).toBe(true);
    // after the pause the text restarts at the last word, but offsets stay relative to the whole paragraph
    expect(synth.spoken[1]?.text).toBe('two three');
    synth.handlers().boundary(0, 3);
    synth.handlers().boundary(4, 5);
    synth.handlers().end();
    expect(events).toEqual([
      'start:s1',
      'range:s1:0-3',
      'range:s1:4-7',
      'range:s1:4-7',
      'range:s1:8-13',
      'done:s1',
    ]);
  });

  it('a cancel caused by pause or by a new speech is not an error, and a real error is', async () => {
    const synth = fakeSynth();
    const backend = createWebSpeechBackend(synth.api);
    const { l, events } = listener();
    backend.listen(l);
    await backend.checkVoice('en');
    await backend.speak({ id: 's1', text: 'hello there', langTag: 'en-US', rate: 1 });
    const first = synth.handlers();
    await backend.speak({ id: 's2', text: 'again', langTag: 'en-US', rate: 1 });
    first.end(); // stale
    first.error('canceled');
    synth.handlers().error('canceled');
    synth.handlers().error('language-unavailable');
    await backend.speak({ id: 's3', text: 'again', langTag: 'en-US', rate: 1 });
    synth.handlers().error('network');
    await backend.speak({ id: 's4', text: 'again', langTag: 'en-US', rate: 1 });
    synth.handlers().error('synthesis-failed');
    expect(events).toEqual(['error:s2:missing-data', 'error:s3:network', 'error:s4:engine']);
  });

  it('a rate change while speaking restarts from the last word at the new rate', async () => {
    const synth = fakeSynth();
    const backend = createWebSpeechBackend(synth.api);
    await backend.checkVoice('en');
    await backend.speak({ id: 's1', text: 'one two three', langTag: 'en-US', rate: 1 });
    synth.handlers().boundary(4, 3);
    await backend.setRate(2);
    expect(synth.spoken).toHaveLength(2);
    expect(synth.spoken[1]).toMatchObject({ text: 'two three', options: { rate: 2 } });
  });

  it('wordEnd finds the end of the word at an offset', () => {
    expect(wordEnd('one two', 0)).toBe(3);
    expect(wordEnd('one two', 4)).toBe(7);
    expect(wordEnd('ab', 2)).toBe(2);
  });
});

describe('simulation backend (silent)', () => {
  it('is labelled simulation and not audible, and walks time at the rate', async () => {
    const backend = createSimulationBackend({ charactersPerSecond: 10 });
    expect(backend).toMatchObject({ engine: 'simulation', audible: false, canInstallVoice: false });
    const { l, events } = listener();
    backend.listen(l);
    await backend.speak({ id: 'a', text: 'x'.repeat(30), langTag: 'en-US', rate: 2 });
    await settle();
    vi.advanceTimersByTime(1499);
    expect(events).toEqual(['start:a']);
    vi.advanceTimersByTime(2);
    expect(events).toEqual(['start:a', 'done:a']);
  });

  it('pause keeps the remaining time; resume finishes it; a rate change re-times it', async () => {
    const backend = createSimulationBackend({ charactersPerSecond: 10 });
    const { l, events } = listener();
    backend.listen(l);
    await backend.speak({ id: 'a', text: 'x'.repeat(40), langTag: 'en-US', rate: 1 }); // 4 s
    vi.advanceTimersByTime(1000);
    await backend.pause();
    vi.advanceTimersByTime(10_000);
    expect(events).not.toContain('done:a');
    expect(await backend.resume()).toBe(true);
    await backend.setRate(3); // 3 s left at 1x = 1 s at 3x
    vi.advanceTimersByTime(999);
    expect(events).not.toContain('done:a');
    vi.advanceTimersByTime(2);
    expect(events).toContain('done:a');
    expect(await backend.resume()).toBe(false);
  });

  it('checks every language as available (it makes no sound anyway)', async () => {
    const backend = createSimulationBackend();
    expect(await backend.checkVoice('ar')).toEqual({ ok: true, langTag: 'ar-SA' });
  });
});

describe('engine choice and honest labelling', () => {
  it('uses the Android plugin only when told it is native', () => {
    const fake = createFakeNativePlugin();
    const tts = createTts({ native: true, plugin: fake.plugin, storage: null, webSpeech: null });
    expect(tts).toMatchObject({ engine: 'android-native', audible: true, canInstallVoice: true });
    expect(tts.getState().engine).toBe('android-native');
    tts.dispose();
  });

  it('in a browser it is the browser voice, labelled as such', () => {
    const synth = {
      voices: () => [],
      onVoicesChanged: () => () => undefined,
      speak: () => undefined,
      cancel: () => undefined,
    };
    const tts = createTts({ native: false, webSpeech: synth, storage: null });
    expect(tts).toMatchObject({ engine: 'web-speech', audible: true, canInstallVoice: false });
    tts.dispose();
  });

  it('with no speech at all it is the silent simulation, and says it makes no sound', () => {
    const tts = createTts({ native: false, webSpeech: null, storage: null });
    expect(tts).toMatchObject({ engine: 'simulation', audible: false });
    expect(tts.getState()).toMatchObject({ engine: 'simulation', audible: false });
    tts.dispose();
  });

  it('end to end on the fake Android bridge: Arabic missing shows missing-voice and never speaks', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('ar-SA', nativeStatus('missingData'));
    fake.status.set('ar', nativeStatus('missingData'));
    const tts = createTts({ native: true, plugin: fake.plugin, storage: null, startTimeoutMs: 0 });
    tts.load([{ id: 'b_ar000001', text: 'ش 1: 6 غرز' }], 'ar');
    tts.speak(0);
    await settle(40);
    expect(tts.getState()).toMatchObject({
      status: 'missing-voice',
      voiceProblem: 'missing-data',
      engine: 'android-native',
    });
    expect(fake.speaks).toHaveLength(0);
    expect(await tts.installVoice()).toBe(true);
    expect(fake.calls).toContain('openInstallData');
    tts.dispose();
  });

  it('end to end on the fake Android bridge: English plays, advances on ttsDone and follows ranges', async () => {
    const fake = createFakeNativePlugin();
    fake.status.set('en-US', nativeStatus('available'));
    const tts = createTts({ native: true, plugin: fake.plugin, storage: null, startTimeoutMs: 0 });
    tts.load(
      [
        { id: 'b_en000001', text: 'First paragraph' },
        { id: 'b_en000002', text: 'Second paragraph' },
      ],
      'en',
    );
    tts.speak(0);
    await settle(40);
    const first = fake.speaks[0];
    expect(first).toMatchObject({ text: 'First paragraph', lang: 'en-US' });
    fake.emit('ttsRange', { id: first?.id, start: 6, end: 15 });
    expect(tts.getState().range).toEqual({ unitId: 'b_en000001', start: 6, end: 15 });
    fake.emit('ttsDone', { id: first?.id });
    await settle(40);
    expect(fake.speaks[1]).toMatchObject({ text: 'Second paragraph' });
    tts.dispose();
  });
});
