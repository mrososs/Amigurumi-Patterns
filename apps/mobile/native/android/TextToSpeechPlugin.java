package sa.amigurumi.patterns;

import android.content.ActivityNotFoundException;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.media.AudioAttributes;
import android.media.AudioFocusRequest;
import android.media.AudioManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;
import android.speech.tts.Voice;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Real text-to-speech for the voice reader: a thin wrapper around android.speech.tts.TextToSpeech.
 * No dependency beyond Capacitor and the Android framework. NOT tested on a device (see
 * docs/development/NATIVE-TEXT-TO-SPEECH.md for the verification checklist).
 *
 * Threading: every state change runs on the main looper. Capacitor calls plugin methods on its own thread and the
 * engine calls its callbacks on binder threads, so both hop to `main` first. That keeps this class free of locks.
 *
 * Offsets: all character offsets in events and arguments are UTF-16 offsets into the exact `text` passed to speak(),
 * which is the same plain text the web side maps onto the article. The text is never rewritten.
 *
 * Pause: Android's TextToSpeech has no pause. pause() stops the engine and remembers `lastOffset` (the start of the last
 * word reported by onRangeStart, or the start of the current chunk when the engine reports no ranges). resume() speaks
 * again from there.
 *
 * Events (notifyListeners): ttsStart {id}, ttsRange {id,start,end}, ttsDone {id}, ttsError {id,code},
 * ttsInterrupted {id,reason,offset} (reason: focusLoss | focusLossTransient | noisy).
 */
@CapacitorPlugin(name = "NativeTts")
public class TextToSpeechPlugin extends Plugin {

  private static final int MAX_CHUNK_CAP = 3500;
  private static final int MAX_VOICES = 40;
  private static final float MIN_RATE = 0.5f;
  private static final float MAX_RATE = 2.0f;

  /**
   * Audio focus request. Speech content, played on the media volume (so the hardware volume keys behave as for an
   * audiobook). GAIN_TRANSIENT_MAY_DUCK is what the product asked for; AUDIOFOCUS_GAIN is the alternative for a
   * long-form reader (other apps pause instead of ducking). Change it here only after a device test.
   */
  private static final int FOCUS_GAIN = AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK;

  private final Handler main = new Handler(Looper.getMainLooper());

  private TextToSpeech tts;
  private boolean ready;
  private boolean initializing;
  private int engineGeneration;
  private final List<Waiter> waiters = new ArrayList<>();

  private float rate = 1.0f;

  // The utterance being read (null when idle). `seq` changes on every (re)start so callbacks of older speech are ignored.
  private String currentId;
  private String currentText;
  private int seq;
  private int[] chunkStarts = new int[0];
  private int chunkCount;
  private int lastOffset;
  private boolean playing;
  private boolean paused;

  private AudioFocusRequest focusRequest;
  private boolean hasFocus;
  private boolean receiverRegistered;

  private static final class Waiter {
    final PluginCall call;
    final Runnable action;
    final boolean softFail;

    Waiter(PluginCall call, Runnable action, boolean softFail) {
      this.call = call;
      this.action = action;
      this.softFail = softFail;
    }
  }

  private final AudioManager.OnAudioFocusChangeListener focusListener =
    change -> main.post(() -> onFocusChange(change));

  private final BroadcastReceiver noisyReceiver =
    new BroadcastReceiver() {
      @Override
      public void onReceive(Context context, Intent intent) {
        if (AudioManager.ACTION_AUDIO_BECOMING_NOISY.equals(intent.getAction())) {
          main.post(() -> interrupt("noisy"));
        }
      }
    };

  @Override
  public void load() {
    main.post(() -> {
      try {
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) {
          getContext().registerReceiver(noisyReceiver, filter, Context.RECEIVER_NOT_EXPORTED);
        } else {
          getContext().registerReceiver(noisyReceiver, filter);
        }
        receiverRegistered = true;
      } catch (RuntimeException ignored) {
        // headset-unplug pausing is a convenience, never a reason to fail the plugin
      }
    });
  }

  // ---- plugin methods ------------------------------------------------------------------------------------------

  /** Engine present? Is `lang` (a BCP-47 tag such as ar-SA) usable? Which voices exist for that language? */
  @PluginMethod
  public void getStatus(final PluginCall call) {
    final String tag = call.getString("lang", "en-US");
    withEngine(call, () -> call.resolve(statusFor(tag)), true);
  }

  @PluginMethod
  public void getVoices(final PluginCall call) {
    withEngine(
      call,
      () -> {
        JSObject result = new JSObject();
        result.put("voices", voicesFor(null));
        call.resolve(result);
      },
      true
    );
  }

  @PluginMethod
  public void speak(final PluginCall call) {
    final String id = call.getString("id");
    final String text = call.getString("text");
    final String lang = call.getString("lang");
    final Double requestedRate = call.getDouble("rate", 1.0);
    final Integer startOffset = call.getInt("startOffset", 0);
    if (id == null || id.isEmpty() || text == null || lang == null || lang.isEmpty()) {
      call.reject("INVALID_ARGUMENTS");
      return;
    }
    withEngine(call, () -> doSpeak(call, id, text, lang, requestedRate, startOffset), false);
  }

  @PluginMethod
  public void stop(final PluginCall call) {
    main.post(() -> {
      stopInternal();
      call.resolve();
    });
  }

  @PluginMethod
  public void pause(final PluginCall call) {
    main.post(() -> {
      boolean wasPlaying = pauseInternal();
      JSObject result = new JSObject();
      result.put("paused", wasPlaying || paused);
      result.put("id", currentId);
      result.put("offset", lastOffset);
      call.resolve(result);
    });
  }

  @PluginMethod
  public void resume(final PluginCall call) {
    main.post(() -> {
      JSObject result = new JSObject();
      if (ready && tts != null && paused && currentText != null) {
        if (!begin(lastOffset)) {
          call.reject("AUDIO_FOCUS_DENIED");
          return;
        }
        paused = false;
        result.put("resumed", true);
        result.put("offset", lastOffset);
      } else {
        result.put("resumed", false);
      }
      call.resolve(result);
    });
  }

  /** 0.5 to 2.0. Applies to the next utterance; when playing, the current one restarts from the last spoken word. */
  @PluginMethod
  public void setRate(final PluginCall call) {
    final Double requested = call.getDouble("rate");
    if (requested == null) {
      call.reject("INVALID_ARGUMENTS");
      return;
    }
    main.post(() -> {
      rate = clampRate(requested.floatValue());
      if (ready && tts != null) tts.setSpeechRate(rate);
      boolean restarted = false;
      if (ready && tts != null && playing && currentText != null) {
        restarted = begin(lastOffset);
      }
      JSObject result = new JSObject();
      result.put("rate", rate);
      result.put("restarted", restarted);
      call.resolve(result);
    });
  }

  /** Opens the system voice-data installer, falling back to the text-to-speech settings page. */
  @PluginMethod
  public void openInstallData(final PluginCall call) {
    main.post(() -> {
      Context context = getContext();
      Intent install = new Intent(TextToSpeech.Engine.ACTION_INSTALL_TTS_DATA);
      install.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      if (tryStart(context, install)) {
        call.resolve(opened("install-data"));
        return;
      }
      Intent settings = new Intent("com.android.settings.TTS_SETTINGS");
      settings.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      if (tryStart(context, settings)) {
        call.resolve(opened("tts-settings"));
        return;
      }
      call.reject("NO_ACTIVITY");
    });
  }

  @Override
  protected void handleOnDestroy() {
    seq++;
    playing = false;
    paused = false;
    currentText = null;
    abandonFocus();
    if (receiverRegistered) {
      try {
        getContext().unregisterReceiver(noisyReceiver);
      } catch (RuntimeException ignored) {
        // already unregistered
      }
      receiverRegistered = false;
    }
    shutdownEngine();
    failWaiters("ENGINE_DESTROYED");
    super.handleOnDestroy();
  }

  // ---- engine lifecycle ----------------------------------------------------------------------------------------

  private void withEngine(final PluginCall call, final Runnable action, final boolean softFail) {
    main.post(() -> {
      if (ready && tts != null) {
        action.run();
        return;
      }
      waiters.add(new Waiter(call, action, softFail));
      if (!initializing) startEngine();
    });
  }

  private void startEngine() {
    initializing = true;
    final int generation = ++engineGeneration;
    try {
      tts =
        new TextToSpeech(
          getContext().getApplicationContext(),
          status -> main.post(() -> onInit(generation, status))
        );
    } catch (RuntimeException error) {
      initializing = false;
      tts = null;
      failWaiters("ENGINE_UNAVAILABLE");
    }
  }

  private void onInit(int generation, int status) {
    if (generation != engineGeneration) return; // an engine that was shut down meanwhile
    initializing = false;
    if (status != TextToSpeech.SUCCESS || tts == null) {
      shutdownEngine();
      failWaiters("ENGINE_UNAVAILABLE");
      return;
    }
    try {
      tts.setAudioAttributes(audioAttributes());
      tts.setOnUtteranceProgressListener(progressListener);
      tts.setSpeechRate(rate);
    } catch (RuntimeException error) {
      shutdownEngine();
      failWaiters("ENGINE_UNAVAILABLE");
      return;
    }
    ready = true;
    List<Waiter> run = new ArrayList<>(waiters);
    waiters.clear();
    for (Waiter waiter : run) waiter.action.run();
  }

  private void shutdownEngine() {
    engineGeneration++;
    ready = false;
    initializing = false;
    if (tts != null) {
      try {
        tts.stop();
        tts.shutdown();
      } catch (RuntimeException ignored) {
        // the engine process may already be gone
      }
      tts = null;
    }
  }

  private void failWaiters(String code) {
    List<Waiter> failed = new ArrayList<>(waiters);
    waiters.clear();
    for (Waiter waiter : failed) {
      if (waiter.softFail) waiter.call.resolve(unavailableStatus());
      else waiter.call.reject(code);
    }
  }

  // ---- speaking ------------------------------------------------------------------------------------------------

  private void doSpeak(
    PluginCall call,
    String id,
    String text,
    String lang,
    Double requestedRate,
    Integer startOffset
  ) {
    rate = clampRate(requestedRate == null ? 1.0f : requestedRate.floatValue());
    tts.setSpeechRate(rate);

    // Never fall back to another language's voice: if the language is not usable, say so.
    int languageResult = tts.setLanguage(Locale.forLanguageTag(lang));
    if (languageResult == TextToSpeech.LANG_MISSING_DATA) {
      call.reject("MISSING_DATA");
      return;
    }
    if (languageResult == TextToSpeech.LANG_NOT_SUPPORTED) {
      call.reject("NOT_SUPPORTED");
      return;
    }

    currentId = id;
    currentText = text;
    paused = false;
    lastOffset = Math.max(0, Math.min(startOffset == null ? 0 : startOffset, text.length()));
    if (!begin(lastOffset)) {
      call.reject("AUDIO_FOCUS_DENIED");
      return;
    }
    call.resolve();
  }

  /**
   * (Re)starts the current text from `fromOffset`: flushes anything speaking and queues the chunks. Returns false when
   * audio focus was denied (for example during a phone call).
   */
  private boolean begin(int fromOffset) {
    if (tts == null || currentText == null) return false;
    if (!requestFocus()) {
      playing = false;
      return false;
    }
    seq++;
    final int mySeq = seq;
    int max = Math.max(200, Math.min(MAX_CHUNK_CAP, TextToSpeech.getMaxSpeechInputLength() - 100));
    List<int[]> chunks = splitChunks(currentText, fromOffset, max);
    chunkCount = chunks.size();
    chunkStarts = new int[chunkCount];
    playing = true;
    if (chunkCount == 0) {
      // Nothing speakable (blank text): finish at once, but asynchronously like a real utterance.
      final String id = currentId;
      tts.stop();
      main.post(() -> {
        if (mySeq == seq) finishCurrent(id);
      });
      return true;
    }
    for (int i = 0; i < chunkCount; i++) {
      int[] chunk = chunks.get(i);
      chunkStarts[i] = chunk[0];
      String piece = currentText.substring(chunk[0], chunk[1]);
      int mode = i == 0 ? TextToSpeech.QUEUE_FLUSH : TextToSpeech.QUEUE_ADD;
      int result = tts.speak(piece, mode, new Bundle(), mySeq + ":" + i);
      if (result != TextToSpeech.SUCCESS) {
        final String id = currentId;
        playing = false;
        main.post(() -> {
          if (mySeq == seq) notifyError(id, TextToSpeech.ERROR);
        });
        return true;
      }
    }
    return true;
  }

  /** Splits text[from..] at sentence ends, else at spaces, so that no piece is longer than `max`. Blank pieces are dropped. */
  static List<int[]> splitChunks(String text, int from, int max) {
    List<int[]> chunks = new ArrayList<>();
    int length = text.length();
    int start = Math.max(0, from);
    while (start < length) {
      int end = Math.min(length, start + max);
      if (end < length) {
        int cut = lastBreak(text, start + max / 2, end);
        if (cut > start) end = cut;
      }
      if (!text.substring(start, end).trim().isEmpty()) chunks.add(new int[] { start, end });
      start = end;
    }
    return chunks;
  }

  private static int lastBreak(String text, int from, int to) {
    int space = -1;
    for (int i = to - 1; i >= from; i--) {
      char c = text.charAt(i);
      if (c == '.' || c == '!' || c == '?' || c == '\n' || c == '؟' || c == '۔') return i + 1;
      if (space < 0 && Character.isWhitespace(c)) space = i + 1;
    }
    return space;
  }

  private final UtteranceProgressListener progressListener =
    new UtteranceProgressListener() {
      @Override
      public void onStart(final String utteranceId) {
        main.post(() -> {
          int[] key = parse(utteranceId);
          if (key == null) return;
          lastOffset = chunkStarts[key[1]];
          if (key[1] == 0) notifyId("ttsStart", currentId);
        });
      }

      // API 26+. Devices below never call it; resume then restarts the current chunk.
      @Override
      public void onRangeStart(final String utteranceId, final int start, final int end, final int frame) {
        main.post(() -> {
          int[] key = parse(utteranceId);
          if (key == null) return;
          int base = chunkStarts[key[1]];
          lastOffset = base + start;
          JSObject event = new JSObject();
          event.put("id", currentId);
          event.put("start", base + start);
          event.put("end", base + end);
          notifyListeners("ttsRange", event);
        });
      }

      @Override
      public void onDone(final String utteranceId) {
        main.post(() -> {
          int[] key = parse(utteranceId);
          if (key == null || key[1] != chunkCount - 1) return;
          finishCurrent(currentId);
        });
      }

      @Override
      public void onError(final String utteranceId) {
        onError(utteranceId, TextToSpeech.ERROR);
      }

      @Override
      public void onError(final String utteranceId, final int errorCode) {
        main.post(() -> {
          if (parse(utteranceId) == null) return;
          playing = false;
          notifyError(currentId, errorCode);
        });
      }

      // onStop is ignored on purpose: we stop the engine ourselves (pause, stop, rate change) and bump `seq`.
    };

  /** [seq, chunk] when the utterance belongs to the speech that is current, otherwise null (stale callback). */
  private int[] parse(String utteranceId) {
    if (utteranceId == null || currentId == null) return null;
    int colon = utteranceId.indexOf(':');
    if (colon <= 0) return null;
    try {
      int utteranceSeq = Integer.parseInt(utteranceId.substring(0, colon));
      int chunk = Integer.parseInt(utteranceId.substring(colon + 1));
      if (utteranceSeq != seq || chunk < 0 || chunk >= chunkStarts.length) return null;
      return new int[] { utteranceSeq, chunk };
    } catch (NumberFormatException error) {
      return null;
    }
  }

  private void finishCurrent(String id) {
    playing = false;
    paused = false;
    currentText = null;
    notifyId("ttsDone", id);
  }

  private void notifyError(String id, int code) {
    JSObject event = new JSObject();
    event.put("id", id);
    event.put("code", code);
    notifyListeners("ttsError", event);
  }

  private void notifyId(String name, String id) {
    JSObject event = new JSObject();
    event.put("id", id);
    notifyListeners(name, event);
  }

  // ---- pause, stop, interruptions --------------------------------------------------------------------------------

  /** Stops the engine and keeps text + offset so resume() can continue. Returns true when something was playing. */
  private boolean pauseInternal() {
    if (!playing || currentText == null) return false;
    seq++;
    playing = false;
    paused = true;
    if (tts != null) tts.stop();
    abandonFocus();
    return true;
  }

  private void stopInternal() {
    seq++;
    playing = false;
    paused = false;
    currentText = null;
    currentId = null;
    if (ready && tts != null) tts.stop();
    abandonFocus();
  }

  private void interrupt(String reason) {
    String id = currentId;
    if (!pauseInternal()) return;
    JSObject event = new JSObject();
    event.put("id", id);
    event.put("reason", reason);
    event.put("offset", lastOffset);
    notifyListeners("ttsInterrupted", event);
  }

  private void onFocusChange(int change) {
    if (change == AudioManager.AUDIOFOCUS_LOSS || change == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) {
      hasFocus = false; // the system took it: ask again on the next start
      interrupt(change == AudioManager.AUDIOFOCUS_LOSS ? "focusLoss" : "focusLossTransient");
      abandonFocus();
    }
    // AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK: speech keeps going (the other app lowers or mixes). GAIN: nothing to do.
  }

  // ---- audio ---------------------------------------------------------------------------------------------------

  private AudioAttributes audioAttributes() {
    return new AudioAttributes.Builder()
      .setUsage(AudioAttributes.USAGE_MEDIA)
      .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
      .build();
  }

  private boolean requestFocus() {
    if (hasFocus) return true;
    AudioManager manager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    if (manager == null) return true; // no audio manager: speak anyway, the engine reports real failures
    int result;
    if (Build.VERSION.SDK_INT >= 26) {
      focusRequest =
        new AudioFocusRequest.Builder(FOCUS_GAIN)
          .setAudioAttributes(audioAttributes())
          .setOnAudioFocusChangeListener(focusListener, main)
          .build();
      result = manager.requestAudioFocus(focusRequest);
    } else {
      result = manager.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, FOCUS_GAIN);
    }
    hasFocus =
      result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED ||
      (Build.VERSION.SDK_INT >= 26 && result == AudioManager.AUDIOFOCUS_REQUEST_DELAYED);
    return hasFocus;
  }

  private void abandonFocus() {
    hasFocus = false; // abandoning when nothing is held is harmless
    AudioManager manager = (AudioManager) getContext().getSystemService(Context.AUDIO_SERVICE);
    if (manager == null) return;
    if (Build.VERSION.SDK_INT >= 26) {
      if (focusRequest != null) manager.abandonAudioFocusRequest(focusRequest);
      focusRequest = null;
    } else {
      manager.abandonAudioFocus(focusListener);
    }
  }

  // ---- status --------------------------------------------------------------------------------------------------

  private JSObject statusFor(String tag) {
    JSObject status = new JSObject();
    Locale locale = Locale.forLanguageTag(tag);
    status.put("engineReady", true);
    status.put("engine", tts.getDefaultEngine());
    status.put("sdkInt", Build.VERSION.SDK_INT);
    status.put("lang", tag);
    status.put("maxInputLength", TextToSpeech.getMaxSpeechInputLength());
    status.put("rangeEvents", Build.VERSION.SDK_INT >= 26);
    JSArray voices = voicesFor(locale.getLanguage());
    status.put("voices", voices);

    int result = tts.isLanguageAvailable(locale);
    String availability;
    if (result >= TextToSpeech.LANG_AVAILABLE) availability = "available";
    else if (result == TextToSpeech.LANG_MISSING_DATA) availability = "missingData";
    else availability = "notSupported";
    // Some engines say "available" while every voice of the language is listed as not installed.
    if (availability.equals("available") && voices.length() > 0 && allNotInstalled(voices)) {
      availability = "missingData";
    }
    status.put("availability", availability);
    return status;
  }

  private JSObject unavailableStatus() {
    JSObject status = new JSObject();
    status.put("engineReady", false);
    status.put("sdkInt", Build.VERSION.SDK_INT);
    status.put("availability", "notSupported");
    status.put("voices", new JSArray());
    return status;
  }

  private static boolean allNotInstalled(JSArray voices) {
    for (int i = 0; i < voices.length(); i++) {
      try {
        if (voices.getJSONObject(i).optBoolean("installed", true)) return false;
      } catch (org.json.JSONException error) {
        return false;
      }
    }
    return true;
  }

  /** Basic voice info, optionally only for one language code (such as "ar"). */
  private JSArray voicesFor(String language) {
    JSArray list = new JSArray();
    Set<Voice> voices;
    try {
      voices = tts.getVoices(); // can be null or throw on some engines
    } catch (RuntimeException error) {
      return list;
    }
    if (voices == null) return list;
    int count = 0;
    for (Voice voice : voices) {
      if (count >= MAX_VOICES) break;
      Locale locale = voice.getLocale();
      if (language != null && (locale == null || !language.equalsIgnoreCase(locale.getLanguage()))) continue;
      JSObject item = new JSObject();
      item.put("name", voice.getName());
      item.put("lang", locale == null ? "" : locale.toLanguageTag());
      item.put("quality", voice.getQuality());
      item.put("networkRequired", voice.isNetworkConnectionRequired());
      Set<String> features = voice.getFeatures();
      boolean installed = features == null || !features.contains(TextToSpeech.Engine.KEY_FEATURE_NOT_INSTALLED);
      item.put("installed", installed);
      list.put(item);
      count++;
    }
    return list;
  }

  // ---- small helpers ---------------------------------------------------------------------------------------------

  private static float clampRate(float value) {
    if (Float.isNaN(value)) return 1.0f;
    return Math.max(MIN_RATE, Math.min(MAX_RATE, value));
  }

  private static boolean tryStart(Context context, Intent intent) {
    try {
      context.startActivity(intent);
      return true;
    } catch (ActivityNotFoundException | SecurityException error) {
      return false;
    }
  }

  private static JSObject opened(String what) {
    JSObject result = new JSObject();
    result.put("opened", what);
    return result;
  }
}
