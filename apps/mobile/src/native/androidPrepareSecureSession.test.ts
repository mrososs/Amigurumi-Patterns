import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PLUGIN_CLASSES,
  SECURE_SESSION_PREFS,
  backupRuleWarnings,
  patchMainActivity,
  prepare,
  renderJavaMainActivity,
} from '../../scripts/android-prepare.mjs';

const EMPTY = `package sa.amigurumi.patterns;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {}
`;
const NATIVE_DIR = join(import.meta.dirname, '..', '..', 'native', 'android');
const SECURE = 'registerPlugin(SecureSessionPlugin.class);';

describe('registering the secure session plugin as the third plugin', () => {
  it('registers all three before super.onCreate, once', () => {
    expect(PLUGIN_CLASSES).toHaveLength(3);
    const patched = patchMainActivity(EMPTY, 'java');
    const superCall = patched.indexOf('super.onCreate(savedInstanceState);');
    for (const name of PLUGIN_CLASSES) {
      const at = patched.indexOf(`registerPlugin(${name}.class);`);
      expect(at, name).toBeGreaterThan(-1);
      expect(at, name).toBeLessThan(superCall);
    }
    expect(patchMainActivity(patched, 'java')).toBe(patched);
    expect(renderJavaMainActivity('sa.amigurumi.patterns')).toContain(SECURE);
  });

  it('adds only the missing registration to an activity prepared before this plugin existed', () => {
    const before = patchMainActivity(EMPTY, 'java', [
      'ContentProtectionPlugin',
      'TextToSpeechPlugin',
    ]);
    expect(before).not.toContain('SecureSessionPlugin');
    const after = patchMainActivity(before, 'java');
    expect(after.match(/registerPlugin\(SecureSessionPlugin/g)).toHaveLength(1);
    expect(after.match(/registerPlugin\(TextToSpeechPlugin/g)).toHaveLength(1);
    expect(after.indexOf(SECURE)).toBeLessThan(after.indexOf('super.onCreate'));
  });

  it('handles Kotlin', () => {
    const kotlin = patchMainActivity(
      'package sa.amigurumi.patterns\n\nimport com.getcapacitor.BridgeActivity\n\nclass MainActivity : BridgeActivity()\n',
      'kt',
    );
    expect(kotlin).toContain('registerPlugin(SecureSessionPlugin::class.java)');
  });
});

describe('prepare with the real plugin sources', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function project(manifest: string): { mobile: string; javaDir: string; manifestFile: string } {
    const mobile = mkdtempSync(join(tmpdir(), 'amigurumi-secure-prepare-'));
    dirs.push(mobile);
    writeFileSync(
      join(mobile, 'capacitor.config.ts'),
      "export default { appId: 'sa.amigurumi.demo' };",
    );
    mkdirSync(join(mobile, 'native', 'android'), { recursive: true });
    for (const name of PLUGIN_CLASSES) {
      writeFileSync(
        join(mobile, 'native', 'android', `${name}.java`),
        readFileSync(join(NATIVE_DIR, `${name}.java`), 'utf8'),
      );
    }
    const main = join(mobile, 'android', 'app', 'src', 'main');
    const javaDir = join(main, 'java', 'sa', 'amigurumi', 'demo');
    mkdirSync(javaDir, { recursive: true });
    writeFileSync(join(javaDir, 'MainActivity.java'), EMPTY.replace('patterns', 'demo'));
    const manifestFile = join(main, 'AndroidManifest.xml');
    writeFileSync(manifestFile, manifest);
    return { mobile, javaDir, manifestFile };
  }

  it('copies the plugin into the app package, registers it, and is idempotent', () => {
    const { mobile, javaDir } = project(
      '<manifest>\n    <application android:allowBackup="false">\n    </application>\n</manifest>\n',
    );
    const first = prepare(mobile);
    // three plugins + MainActivity + manifest
    expect(first.changed).toHaveLength(5);
    expect(first.warnings).toEqual([]);
    const copy = readFileSync(join(javaDir, 'SecureSessionPlugin.java'), 'utf8');
    expect(copy).toContain('package sa.amigurumi.demo;');
    expect(copy).not.toContain('package sa.amigurumi.patterns;');
    expect(readFileSync(join(javaDir, 'MainActivity.java'), 'utf8')).toContain(SECURE);
    expect(prepare(mobile).changed).toEqual([]);
  });

  it('warns when the manifest declares backup or data-extraction rules', () => {
    const { mobile } = project(
      '<manifest>\n    <application android:dataExtractionRules="@xml/rules" android:fullBackupContent="@xml/old">\n    </application>\n</manifest>\n',
    );
    const result = prepare(mobile);
    expect(result.warnings).toHaveLength(1);
    expect(result.warnings[0]).toContain(SECURE_SESSION_PREFS);
  });

  it('stays quiet for a manifest without rules', () => {
    expect(backupRuleWarnings('<application android:allowBackup="false" />')).toEqual([]);
    expect(backupRuleWarnings('<application android:fullBackupContent="@xml/x" />')).toHaveLength(
      1,
    );
  });
});

describe('SecureSessionPlugin.java source guards (these do not prove it works: only a device does)', () => {
  const source = readFileSync(join(NATIVE_DIR, 'SecureSessionPlugin.java'), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  it('is the SecureSession plugin in the app package with the agreed methods', () => {
    expect(source).toContain('package sa.amigurumi.patterns;');
    expect(source).toContain('@CapacitorPlugin(name = "SecureSession")');
    for (const method of ['isAvailable', 'get', 'set', 'remove', 'clear']) {
      expect(source).toMatch(new RegExp(`@PluginMethod\\s+public void ${method}\\(`));
    }
  });

  it('uses an AES-256-GCM key in the Android Keystore that cannot be exported and needs no user authentication', () => {
    expect(code).toContain('"AndroidKeyStore"');
    expect(code).toContain('KeyGenParameterSpec');
    expect(code).toContain('BLOCK_MODE_GCM');
    expect(code).toContain('.setKeySize(256)');
    expect(code).toContain('.setRandomizedEncryptionRequired(true)');
    expect(code).toContain('.setUserAuthenticationRequired(false)');
    expect(code).toContain('"AES/GCM/NoPadding"');
    // StrongBox is tried with a fallback, never required
    expect(code).toContain('setIsStrongBoxBacked(true)');
    expect(code).toMatch(/tryGenerate[\s\S]*catch \(Exception/);
  });

  it('binds the key alias and the entry name as associated data and never supplies its own IV for encryption', () => {
    expect(code).toMatch(/updateAAD\(aad\(name\)\)/);
    expect(code).toContain('KEY_ALIAS + "\\u0000" + name');
    expect(code).toContain('cipher.getIV()');
    expect(code).not.toMatch(/ENCRYPT_MODE,\s*key,\s*new GCMParameterSpec/);
  });

  it('keeps the entries in a private preferences file, written synchronously', () => {
    expect(code).toContain(`"${SECURE_SESSION_PREFS}"`);
    expect(code).toContain('Context.MODE_PRIVATE');
    expect(code).toContain('.commit()');
    expect(code).not.toContain('.apply()');
  });

  it('deletes an unreadable entry and answers absent instead of failing or returning garbage', () => {
    expect(code).toMatch(
      /Dropping an unreadable entry[\s\S]*remove\(name\)\.commit\(\)[\s\S]*JSONObject\.NULL/,
    );
  });

  it('never puts a value, a key name or an exception message into a log line or a rejection', () => {
    for (const line of code.split('\n')) {
      if (/Log\.[a-z]\(/.test(line)) expect(line).not.toMatch(/getMessage|\bvalue\b|\+ name/);
    }
    // the only getMessage() is the one of our own SecureSessionException (fixed texts), never a Keystore message
    expect(code.match(/getMessage\(\)/g)).toHaveLength(1);
    expect(code).toContain('call.reject(error.getMessage(), error.code)');
  });

  it('does not touch the main thread for crypto', () => {
    expect(code).toContain('Executors.newSingleThreadExecutor');
    expect(code).not.toContain('runOnUiThread');
  });
});
