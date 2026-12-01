# Native text-to-speech (voice reader)

Status: **code written, nothing verified on a device.** The unit tests fake the Capacitor bridge and the speech engine; they
prove the state machine and the message handling, not that Android speaks. Every device check below is `NOT RUN`.

The voice reader reads the pattern aloud with the phone's own text-to-speech engine (`android.speech.tts.TextToSpeech`). It does
not use a paid or online AI voice service.

## Architecture

```
Reader page ── useVoiceReader / useVoiceFollow ── MiniPlayer, VoiceSheet
                         │
                 src/native/tts.ts            state machine: queue, pause/resume, repeat, speed, sleep timer
                         │  TtsBackend (one paragraph at a time)
      ┌──────────────────┼───────────────────────┐
 Android native     Browser voice            Simulation
 (NativeTts plugin) (speechSynthesis)        (silent timer)
 ttsBackends.ts     ttsBackends.ts           ttsBackends.ts
      │
 apps/mobile/native/android/TextToSpeechPlugin.java
```

- **Engine choice** (`createTts`): inside the Android app with the `NativeTts` plugin registered, the Android engine; otherwise
  the browser's `speechSynthesis`; otherwise the silent simulation. `state.engine` is `android-native`, `web-speech` or
  `simulation`, and the UI shows it (`Android voice`, `Browser voice (preview)`, `Simulated, no sound`). The web voices are a
  development preview and are never described as the Android voice. If the app is built without the plugin class registered,
  the reader falls back to the browser voice and says so.
- **Queue:** the article's text blocks (`listTextBlocks`) are the paragraphs, in reading order. Blank paragraphs are skipped.
  One utterance per paragraph; when the engine reports `done` the service starts the next one; after the last it is `finished`.
- **State machine** (`TtsState.status`): `idle`, `loading` (checking the voice), `playing`, `paused`, `finished`, `error`,
  `missing-voice`. Events from an older utterance are ignored (every speech has a unique id).
- **Language:** from the pattern (`pattern.locale`), not the UI language. `ar` tries `ar-SA`, then `ar`; `en` tries `en-US`,
  then `en`. The first tag that the engine reports as available is used for the whole session.
- **Speed:** 0.5 to 2.0 (chips 0.75, 1, 1.25, 1.5, 1.75, 2). Remembered in the app's non-sensitive web storage (`amg:tts.rate`),
  not in a token store. It applies to the next paragraph; while playing, the engine restarts the current paragraph from the
  last spoken word at the new speed.
- **Previous / next / repeat:** previous and next move by paragraph (previous on the first paragraph restarts it); repeat reads
  the current paragraph again from its start. While paused they only move the position; Play then reads that paragraph.
- **Highlight:** the paragraph being read, and the word when the engine reports it (`onRangeStart`, API 26+), are marked with the
  CSS Custom Highlight API (`::highlight(ag-speaking)` and `::highlight(ag-speaking-word)`), the same technique as the reader
  search, so the article DOM is not touched. Older WebViews get the `ag-speaking` class on the paragraph (no word mark). Offsets
  are UTF-16 offsets into the exact paragraph text the engine received (the text is never rewritten), mapped to the DOM with the
  same `rangeFor` helper the search uses (annotation marks, hard breaks and `data-ag-skip` nodes are handled). The paragraph is
  scrolled into view with smooth scrolling that respects the system reduced-motion setting.
- **Leaving the reader:** `ionViewWillLeave` stops the voice (a cached Ionic page stays mounted, so unmount alone is not enough);
  unmount disposes the engine (`stop`, listeners and timers released).
- **Background:** the app lifecycle service reports pause and resume. If the app stays in the background longer than
  `TTS_BACKGROUND_PAUSE_MS` (3 minutes) while playing, the voice pauses (resume is allowed). Coming back checks the voice again
  when it was missing.
- **Interruptions:** if the plugin reports audio focus loss (a call, another app) or headphones being unplugged
  (`ttsInterrupted`), the voice pauses. It does not resume by itself.
- **Sleep timer:** kept. It counts only the time spent listening and pauses the voice at zero.

## The plugin (`TextToSpeechPlugin.java`, plugin name `NativeTts`)

| Method                                          | What it does                                                                                                                                                         |
| ----------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getStatus({ lang })`                           | Engine present? `availability` for the tag: `available`, `missingData` or `notSupported` (`isLanguageAvailable`), voices of that language, API level, range support. |
| `getVoices()`                                   | Basic voice list (name, tag, quality, network required, installed).                                                                                                  |
| `speak({ id, text, lang, rate, startOffset? })` | Sets the language (rejects `MISSING_DATA` or `NOT_SUPPORTED` instead of using another voice), requests audio focus, chunks the text, queues the chunks.              |
| `stop()`                                        | Stops, forgets the text, abandons audio focus.                                                                                                                       |
| `pause()` / `resume()`                          | See below.                                                                                                                                                           |
| `setRate({ rate })`                             | 0.5 to 2.0. Restarts the current paragraph from the last spoken word when playing.                                                                                   |
| `openInstallData()`                             | Starts `TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA` (new task); falls back to `com.android.settings.TTS_SETTINGS`; rejects `NO_ACTIVITY` when neither opens.        |

Events: `ttsStart {id}`, `ttsRange {id,start,end}`, `ttsDone {id}`, `ttsError {id,code}`, `ttsInterrupted {id,reason,offset}`
(`focusLoss`, `focusLossTransient`, `noisy`).

- **Lazy engine:** the `TextToSpeech` object is created on the first call that needs it. A failed `OnInitListener` (no engine, engine
  crashed) rejects the waiting calls with `ENGINE_UNAVAILABLE`, or, for `getStatus`, answers `engineReady: false` (the UI then says
  no voice engine was found). The next call tries again. `handleOnDestroy` stops and shuts the engine down, abandons audio focus
  and unregisters the headphone receiver.
- **Threading:** all state lives on the main looper; Capacitor's thread and the engine's binder threads hop to it first.
- **Long text:** each paragraph is split below `getMaxSpeechInputLength()` (at sentence ends, else spaces) and queued as chunks.
- **Audio:** `AudioAttributes` usage `MEDIA`, content type `SPEECH`, so the hardware volume keys behave as for an audiobook; audio
  focus `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` (the constant `FOCUS_GAIN` in the plugin; `AUDIOFOCUS_GAIN` is the alternative if a
  device test shows other apps should pause rather than duck). FLAG_SECURE (content protection) affects the screen only, not audio,
  so reading continues on a protected pattern.

### How pause really works

Android's `TextToSpeech` has no pause. `pause()` calls `stop()` and keeps the current text and `lastOffset`, the offset of the last
word reported by `onRangeStart` (or the start of the current chunk when the engine reports no ranges, or below API 26).
`resume()` speaks the text again from `lastOffset`, so reading continues from the last spoken word, or from the start of the
current chunk/paragraph in the worst case. Offsets in events stay relative to the whole paragraph. A paragraph that finishes in the
instant it is paused is handled: the position moves to the next paragraph and Play reads it.

### Android API levels

| API | Used for                                                                                                                                    |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 18  | `getMaxSpeechInputLength()`                                                                                                                 |
| 21  | `getVoices()`, `setAudioAttributes`, `speak(text, mode, Bundle, id)`, `onError(id, code)`                                                   |
| 26  | `onRangeStart` (word highlight and exact resume), `AudioFocusRequest` (older devices use the deprecated focus call)                         |
| 30+ | Package visibility: the manifest needs a `<queries>` entry for `android.intent.action.TTS_SERVICE` (added by `scripts/android-prepare.mjs`) |
| 33+ | Receiver registration flag for the headphone receiver (a system broadcast; `RECEIVER_NOT_EXPORTED`)                                         |

Below API 26 there is no word highlight; the paragraph is still marked, and resume restarts the current chunk.

### Registering the plugin

`apps/mobile/scripts/android-prepare.mjs` copies `TextToSpeechPlugin.java` next to `ContentProtectionPlugin.java`, registers both with
`registerPlugin(...)` before `super.onCreate` in `MainActivity`, and adds the TTS `<queries>` entry to `AndroidManifest.xml`. Run it
after `npx cap add android` as described in `apps/mobile/native/android/README.md`. No Gradle dependency and no permission is needed.

## Missing voice handling

Before the first word the service asks the engine whether the pattern's language is usable. If it is not:

- the state becomes `missing-voice` with `voiceProblem` `missing-data` (the engine knows the language but its voice data is not
  installed, or lists every voice of the language as not installed), `not-supported` (the engine does not support the language) or
  `no-engine` (no engine, or it failed to start);
- the voice sheet opens and shows a localized message (Arabic and English) naming the language and saying nothing will be read in
  another language, with **Install voice data** (opens `ACTION_INSTALL_TTS_DATA`, then the TTS settings) and **Check again**;
- if neither settings page can be opened the sheet says where to go by hand (Settings, Language and input, Text-to-speech output);
- when the reader returns to the app the voice is checked again; if it is now available Play becomes ready (it does not start by
  itself);
- the engine also refuses at speak time (`MISSING_DATA`, `NOT_SUPPORTED`, Android error `-9`): same state, never a crash and never
  another language's voice.

In a browser there is no installer: the same state explains how to add a voice in the system or browser settings.

## Limitations (read before promising anything)

- Voice quality, speed range and pronunciation depend on the device's installed engine and voices. We do not ship a voice.
- Arabic may need a voice-data download (and some voices need internet). There is no offline guarantee.
- Numbers (stitch counts) and abbreviations are passed through untouched. An Arabic pattern that uses Western digits is read by
  the Arabic voice; how it pronounces digits and abbreviations such as `sc` or `inc` depends on the voice. Mixed-language text
  inside one paragraph is read entirely with the pattern language's voice.
- **No foreground service yet.** Auto-advance relies on the WebView receiving the `ttsDone` event. With the screen off or the app in
  the background, Android may throttle or suspend the WebView, so reading can stall after the current paragraph. A media service
  with a notification and `MediaSession` (headset buttons, lock-screen controls) is not built; it is listed in `ANDROID-PLAN.md`.
- Pause restarts from the last spoken word, not from the exact audio sample; engines without range events restart the chunk.
- Reading is not resumed automatically after an interruption.
- TalkBack and the voice reader are independent: with TalkBack on, both can speak if the reader moves focus while listening.
- The browser voice is a preview with different voices; `getVoices()` can be empty until the browser loads them.
- The sleep timer counts in the web layer; it is not a native alarm.

## Verification checklist for a real device

Nobody has run these. Record device model, Android version, TTS engine and voices installed, build, date and who ran it. Browser
tests do not prove native text-to-speech.

| #   | Check                                                                                                                              | Result  |
| --- | ---------------------------------------------------------------------------------------------------------------------------------- | ------- |
| 1   | English pattern, English voice installed: Listen reads the first visible paragraph aloud, then continues paragraph by paragraph    | NOT RUN |
| 2   | Arabic pattern, Arabic voice installed: reads in Arabic; Western digits (stitch counts) are read sensibly                          | NOT RUN |
| 3   | Pause stops the sound at once; Play continues from about the last spoken word (note what was repeated)                             | NOT RUN |
| 4   | Pause and resume repeatedly in the same paragraph, and at the very end of a paragraph                                              | NOT RUN |
| 5   | Speed 0.75, 1, 1.5, 2: the speed changes; changing it while playing restarts from about the current word                           | NOT RUN |
| 6   | Next and previous paragraph while playing and while paused; previous on the first paragraph restarts it                            | NOT RUN |
| 7   | Repeat reads the current paragraph again from its start                                                                            | NOT RUN |
| 8   | Highlight: the paragraph is marked and scrolled into view; the word is marked (API 26+); article text and notes are unchanged      | NOT RUN |
| 9   | Highlight with reduced motion enabled: the scroll is instant                                                                       | NOT RUN |
| 10  | Highlight on an old WebView or API below 26: paragraph class only, no crash                                                        | NOT RUN |
| 11  | Arabic voice data removed or never installed: the missing-voice message appears in the UI language, nothing is read in English     | NOT RUN |
| 12  | Install voice data opens the installer (or the TTS settings); after installing and returning, Check again works, Play reads Arabic | NOT RUN |
| 13  | Device with no TTS engine, or engine disabled: "No voice engine found" message, no crash                                           | NOT RUN |
| 14  | Engine that does not support Arabic: the not-supported message                                                                     | NOT RUN |
| 15  | Protected pattern (FLAG_SECURE on): the voice reads normally                                                                       | NOT RUN |
| 16  | TalkBack on: the voice reader controls are reachable and labelled; note interaction with TalkBack speech                           | NOT RUN |
| 17  | Incoming call or another app taking audio focus pauses the voice; Play continues afterwards                                        | NOT RUN |
| 18  | Unplugging wired headphones or disconnecting Bluetooth audio pauses the voice                                                      | NOT RUN |
| 19  | Home button, 10 seconds, return: the voice continues or is paused as designed; after 3+ minutes in the background it is paused     | NOT RUN |
| 20  | Screen off while reading: note whether it keeps reading across paragraphs (expected limitation without a foreground service)       | NOT RUN |
| 21  | Leaving the reader (back, another tab) stops the voice and clears the highlight                                                    | NOT RUN |
| 22  | Rotate the phone and change the font size while listening: the highlight stays on the right paragraph                              | NOT RUN |
| 23  | Sleep timer pauses the voice after the chosen time                                                                                 | NOT RUN |
| 24  | Android 11+ `<queries>` entry present in the built manifest; the engine is found on Android 11, 13 and 14                          | NOT RUN |
| 25  | A very long paragraph (above 4000 characters) is read completely                                                                   | NOT RUN |
| 26  | The status line says "Android voice" in the APK and "Browser voice (preview)" in a browser                                         | NOT RUN |

## Tests that exist (all with fakes)

`src/native/ttsService.test.ts` (queue, advance, previous/next/repeat, pause/resume, rate, missing voice and install, errors,
watchdog, sleep timer, background, cleanup), `ttsBackends.test.ts` (language selection and fallback on a fake bridge, plugin
payload parsing, browser voice offsets after pause, simulation timing, engine labelling), `androidPrepareTts.test.ts` (registration
list and manifest patch, plus source-level guards on the Java file), `features/reader/lib/voiceHighlight.test.ts` (range mapping to
text offsets), `features/reader/composables/voice.test.ts`, `features/reader/components/voiceComponents.test.ts`.
