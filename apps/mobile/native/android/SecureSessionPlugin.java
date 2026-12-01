package sa.amigurumi.patterns;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyInfo;
import android.security.keystore.KeyProperties;
import android.util.Base64;
import android.util.Log;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.GCMParameterSpec;

/**
 * Small secrets (the reader's refresh token) that survive an app restart, encrypted with a key that never leaves the
 * Android Keystore. Platform APIs only: no Gradle dependency (EncryptedSharedPreferences is deprecated and is not used).
 *
 * - Key: one AES-256-GCM key in the "AndroidKeyStore" provider under KEY_ALIAS. Not exportable, no user-authentication
 *   requirement (the app must restore the session silently at start-up), randomized encryption required (the Keystore picks
 *   a fresh random 12-byte IV for every write). StrongBox is requested on API 28+ and the plain Keystore is used when the
 *   device has none.
 * - Entries: one private SharedPreferences file (PREFS_FILE, MODE_PRIVATE). Each value is "v1." + Base64(IV || ciphertext+tag).
 *   The key alias and the entry name are bound in as GCM associated data, so a ciphertext copied to another entry name (or
 *   encrypted under another alias) fails authentication instead of being returned.
 * - Writes use commit() (synchronous), so the promise resolves only after the bytes are on disk.
 * - Any entry that cannot be read (key gone after a restore or a lock-screen reset, key invalidated, tag mismatch,
 *   corrupt text) is DELETED and reported as absent: never an exception to the caller, never garbage. The caller then
 *   signs in again.
 * - All work runs on one background thread, in the order the calls arrived.
 *
 * Methods: isAvailable(), get({key}), set({key,value}), remove({key}), clear().
 *
 * What this does NOT protect: a rooted or otherwise compromised device (code running as the app, or with Keystore access,
 * can ask the Keystore to decrypt), and a device without a lock screen is weaker. Uninstalling the app removes the key and
 * the file. android:allowBackup is false, so the file is not backed up; if backup or data-extraction rules are ever added
 * they MUST exclude PREFS_FILE. NOT tested on a device: see docs/development/NATIVE-SECURE-SESSION.md.
 */
@CapacitorPlugin(name = "SecureSession")
public class SecureSessionPlugin extends Plugin {

  private static final String TAG = "SecureSession";
  private static final String KEY_ALIAS = "sa.amigurumi.patterns.secure_session.v1";
  private static final String PREFS_FILE = "amigurumi_secure_session";
  private static final String ANDROID_KEYSTORE = "AndroidKeyStore";
  private static final String TRANSFORMATION = "AES/GCM/NoPadding";
  private static final String VALUE_PREFIX = "v1.";
  private static final int GCM_TAG_BITS = 128;
  private static final int IV_BYTES = 12;
  private static final int MAX_VALUE_CHARS = 16 * 1024;
  private static final Pattern ENTRY_NAME = Pattern.compile("^[A-Za-z0-9._-]{1,64}$");

  /** One thread, one queue: calls are handled in arrival order and never block the main thread. */
  private static final ExecutorService WORKER = Executors.newSingleThreadExecutor(runnable -> {
    Thread thread = new Thread(runnable, "SecureSession");
    thread.setDaemon(true);
    return thread;
  });

  /** Thrown for a request that cannot be served (bad arguments, Keystore failure); carries the code sent to JavaScript. */
  private static final class SecureSessionException extends Exception {
    final String code;

    SecureSessionException(String code, String message, Throwable cause) {
      super(message, cause);
      this.code = code;
    }
  }

  private interface Task {
    JSObject run() throws Exception;
  }

  // ---- plugin methods -----------------------------------------------------------------------------------------

  @PluginMethod
  public void isAvailable(final PluginCall call) {
    enqueue(call, () -> {
      final JSObject result = new JSObject();
      try {
        final SecretKey key = obtainKey(true);
        // A full round trip proves the Keystore really works on this device, not only that it can hold a key.
        final byte[] probe = "probe".getBytes(StandardCharsets.UTF_8);
        final byte[] sealed = encrypt(key, "availability", probe);
        final byte[] opened = decrypt(key, "availability", sealed);
        result.put("available", Arrays.equals(probe, opened));
        result.put("secureHardware", isInsideSecureHardware(key));
      } catch (Exception error) {
        Log.w(TAG, "Keystore not usable: " + error.getClass().getSimpleName());
        result.put("available", false);
        result.put("secureHardware", false);
      }
      result.put("sdkInt", Build.VERSION.SDK_INT);
      return result;
    });
  }

  @PluginMethod
  public void get(final PluginCall call) {
    final String name = entryName(call);
    if (name == null) return;
    enqueue(call, () -> {
      final JSObject result = new JSObject();
      result.put("value", readEntry(name));
      return result;
    });
  }

  @PluginMethod
  public void set(final PluginCall call) {
    final String name = entryName(call);
    if (name == null) return;
    final String value = call.getString("value");
    if (value == null || value.length() > MAX_VALUE_CHARS) {
      call.reject("Invalid value", "INVALID_ARGUMENT");
      return;
    }
    enqueue(call, () -> {
      writeEntry(name, value);
      return new JSObject();
    });
  }

  @PluginMethod
  public void remove(final PluginCall call) {
    final String name = entryName(call);
    if (name == null) return;
    enqueue(call, () -> {
      if (!prefs().edit().remove(name).commit()) {
        throw new SecureSessionException("WRITE_FAILED", "Could not remove the entry", null);
      }
      return new JSObject();
    });
  }

  @PluginMethod
  public void clear(final PluginCall call) {
    enqueue(call, () -> {
      if (!prefs().edit().clear().commit()) {
        throw new SecureSessionException("WRITE_FAILED", "Could not clear the entries", null);
      }
      // A fresh key for whatever is stored next. Failing to delete it is harmless: no entry refers to it any more.
      try {
        final KeyStore store = keyStore();
        if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS);
      } catch (Exception error) {
        Log.w(TAG, "Could not delete the key: " + error.getClass().getSimpleName());
      }
      return new JSObject();
    });
  }

  // ---- plumbing -----------------------------------------------------------------------------------------------

  /** Validates the `key` argument; rejects the call and returns null when it is not acceptable. */
  private String entryName(PluginCall call) {
    final String name = call.getString("key");
    if (name == null || !ENTRY_NAME.matcher(name).matches()) {
      call.reject("Invalid key", "INVALID_ARGUMENT");
      return null;
    }
    return name;
  }

  private void enqueue(final PluginCall call, final Task task) {
    WORKER.execute(() -> {
      try {
        call.resolve(task.run());
      } catch (SecureSessionException error) {
        // Messages here are fixed texts: never a value, a key name or an exception message from the Keystore.
        call.reject(error.getMessage(), error.code);
      } catch (Exception error) {
        Log.w(TAG, "Unexpected failure: " + error.getClass().getSimpleName());
        call.reject("Secure storage failed", "KEYSTORE_ERROR");
      }
    });
  }

  private SharedPreferences prefs() {
    return getContext().getSharedPreferences(PREFS_FILE, Context.MODE_PRIVATE);
  }

  private static KeyStore keyStore() throws Exception {
    final KeyStore store = KeyStore.getInstance(ANDROID_KEYSTORE);
    store.load(null);
    return store;
  }

  /** Associated data: the alias and the entry name, so entries cannot be swapped or moved between keys. */
  private static byte[] aad(String name) {
    return (KEY_ALIAS + "\u0000" + name).getBytes(StandardCharsets.UTF_8);
  }

  // ---- key ----------------------------------------------------------------------------------------------------

  /** The existing key, or (when `create`) a new one. Null when there is none and none may be created. */
  private static SecretKey obtainKey(boolean create) throws Exception {
    final KeyStore store = keyStore();
    if (store.containsAlias(KEY_ALIAS)) {
      final KeyStore.Entry entry = store.getEntry(KEY_ALIAS, null);
      if (entry instanceof KeyStore.SecretKeyEntry) {
        return ((KeyStore.SecretKeyEntry) entry).getSecretKey();
      }
      store.deleteEntry(KEY_ALIAS); // something else under our alias: replace it
    }
    return create ? generateKey() : null;
  }

  private static SecretKey generateKey() throws Exception {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
      final SecretKey strong = StrongBox.tryGenerate();
      if (strong != null) return strong;
    }
    return generate(baseSpec().build());
  }

  /** AES-256-GCM, not exportable, silent (no user authentication), random IV per encryption. */
  private static KeyGenParameterSpec.Builder baseSpec() {
    return new KeyGenParameterSpec.Builder(
      KEY_ALIAS,
      KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
    )
      .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
      .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
      .setKeySize(256)
      .setRandomizedEncryptionRequired(true)
      .setUserAuthenticationRequired(false);
  }

  private static SecretKey generate(KeyGenParameterSpec spec) throws Exception {
    final KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, ANDROID_KEYSTORE);
    generator.init(spec);
    return generator.generateKey();
  }

  /** API 28+ only, kept in its own class so older devices never load StrongBox types. */
  private static final class StrongBox {
    /** A StrongBox-backed key, or null when this device has no StrongBox. */
    static SecretKey tryGenerate() throws Exception {
      try {
        return generate(baseSpec().setIsStrongBoxBacked(true).build());
      } catch (Exception unavailable) {
        // StrongBoxUnavailableException, or the ProviderException some devices wrap it in: use the ordinary Keystore.
        return null;
      }
    }
  }

  private static boolean isInsideSecureHardware(SecretKey key) {
    try {
      final SecretKeyFactory factory = SecretKeyFactory.getInstance(key.getAlgorithm(), ANDROID_KEYSTORE);
      final KeyInfo info = (KeyInfo) factory.getKeySpec(key, KeyInfo.class);
      return info.isInsideSecureHardware();
    } catch (Exception error) {
      return false;
    }
  }

  // ---- crypto -------------------------------------------------------------------------------------------------

  /** IV || ciphertext+tag. The Keystore generates the IV (randomized encryption is required). */
  private static byte[] encrypt(SecretKey key, String name, byte[] plain) throws Exception {
    final Cipher cipher = Cipher.getInstance(TRANSFORMATION);
    cipher.init(Cipher.ENCRYPT_MODE, key);
    cipher.updateAAD(aad(name));
    final byte[] iv = cipher.getIV();
    if (iv == null || iv.length != IV_BYTES) {
      throw new SecureSessionException("KEYSTORE_ERROR", "Unexpected IV", null);
    }
    final byte[] body = cipher.doFinal(plain);
    final byte[] out = new byte[iv.length + body.length];
    System.arraycopy(iv, 0, out, 0, iv.length);
    System.arraycopy(body, 0, out, iv.length, body.length);
    return out;
  }

  private static byte[] decrypt(SecretKey key, String name, byte[] sealed) throws Exception {
    if (sealed.length < IV_BYTES + GCM_TAG_BITS / 8) {
      throw new IllegalArgumentException("too short");
    }
    final Cipher cipher = Cipher.getInstance(TRANSFORMATION);
    cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(GCM_TAG_BITS, sealed, 0, IV_BYTES));
    cipher.updateAAD(aad(name));
    return cipher.doFinal(sealed, IV_BYTES, sealed.length - IV_BYTES);
  }

  // ---- entries ------------------------------------------------------------------------------------------------

  private void writeEntry(String name, String value) throws Exception {
    byte[] sealed;
    try {
      sealed = encrypt(obtainKey(true), name, value.getBytes(StandardCharsets.UTF_8));
    } catch (Exception first) {
      // A key that cannot be used any more (invalidated, corrupted): replace it once. Old entries become unreadable,
      // which is handled (deleted) when they are read.
      Log.w(TAG, "Replacing the key after: " + first.getClass().getSimpleName());
      try {
        final KeyStore store = keyStore();
        if (store.containsAlias(KEY_ALIAS)) store.deleteEntry(KEY_ALIAS);
        sealed = encrypt(generateKey(), name, value.getBytes(StandardCharsets.UTF_8));
      } catch (Exception second) {
        throw new SecureSessionException("KEYSTORE_ERROR", "Could not encrypt the value", second);
      }
    }
    final String text = VALUE_PREFIX + Base64.encodeToString(sealed, Base64.NO_WRAP);
    if (!prefs().edit().putString(name, text).commit()) {
      throw new SecureSessionException("WRITE_FAILED", "Could not write the entry", null);
    }
  }

  /** The decrypted value, or JSONObject.NULL (absent). An unreadable entry is deleted and reported as absent. */
  private Object readEntry(String name) {
    final String text = prefs().getString(name, null);
    if (text == null) return JSONObject.NULL;
    try {
      if (!text.startsWith(VALUE_PREFIX)) throw new IllegalArgumentException("unknown format");
      final byte[] sealed = Base64.decode(text.substring(VALUE_PREFIX.length()), Base64.NO_WRAP);
      final SecretKey key = obtainKey(false);
      if (key == null) throw new IllegalStateException("key is gone");
      return new String(decrypt(key, name, sealed), StandardCharsets.UTF_8);
    } catch (Exception error) {
      // KeyPermanentlyInvalidatedException, AEADBadTagException, a missing key after a restore, corrupt text...
      Log.w(TAG, "Dropping an unreadable entry: " + error.getClass().getSimpleName());
      prefs().edit().remove(name).commit();
      return JSONObject.NULL;
    }
  }
}
