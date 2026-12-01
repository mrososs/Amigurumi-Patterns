import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  PLUGIN_CLASSES,
  patchMainActivity,
  patchManifest,
  prepare,
  renderJavaMainActivity,
} from '../../scripts/android-prepare.mjs';

const EMPTY = `package sa.amigurumi.patterns;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {}
`;

describe('registering the text-to-speech plugin with the other plugins', () => {
  it('registers every plugin before super.onCreate', () => {
    expect(PLUGIN_CLASSES).toEqual([
      'ContentProtectionPlugin',
      'TextToSpeechPlugin',
      'SecureSessionPlugin',
    ]);
    const patched = patchMainActivity(EMPTY, 'java');
    const tts = patched.indexOf('registerPlugin(TextToSpeechPlugin.class);');
    const protection = patched.indexOf('registerPlugin(ContentProtectionPlugin.class);');
    const superCall = patched.indexOf('super.onCreate(savedInstanceState);');
    expect(tts).toBeGreaterThan(-1);
    expect(protection).toBeGreaterThan(-1);
    expect(Math.max(tts, protection)).toBeLessThan(superCall);
    expect(patchMainActivity(patched, 'java')).toBe(patched);
  });

  it('adds only the missing registration to an activity that already registers the first plugin', () => {
    const first = patchMainActivity(EMPTY, 'java', ['ContentProtectionPlugin']);
    expect(first).not.toContain('TextToSpeechPlugin');
    const both = patchMainActivity(first, 'java');
    expect(both.match(/registerPlugin\(ContentProtectionPlugin/g)).toHaveLength(1);
    expect(both.match(/registerPlugin\(TextToSpeechPlugin/g)).toHaveLength(1);
  });

  it('handles Kotlin and the generated activity', () => {
    const kotlin = patchMainActivity(
      'package sa.amigurumi.patterns\n\nimport com.getcapacitor.BridgeActivity\n\nclass MainActivity : BridgeActivity()\n',
      'kt',
    );
    expect(kotlin).toContain('registerPlugin(TextToSpeechPlugin::class.java)');
    expect(renderJavaMainActivity('sa.amigurumi.patterns')).toContain(
      'registerPlugin(TextToSpeechPlugin.class);',
    );
  });

  it('adds the Android 11 engine visibility query to the manifest once', () => {
    const manifest = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application android:label="x">
    </application>

</manifest>
`;
    const patched = patchManifest(manifest);
    expect(patched).toContain('android.intent.action.TTS_SERVICE');
    expect(patched.indexOf('<queries>')).toBeLessThan(patched.indexOf('<application'));
    expect(patchManifest(patched)).toBe(patched);
  });
});

describe('prepare with both plugins', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  it('copies both, registers both, patches the manifest, and is idempotent', () => {
    const mobile = mkdtempSync(join(tmpdir(), 'amigurumi-tts-prepare-'));
    dirs.push(mobile);
    writeFileSync(
      join(mobile, 'capacitor.config.ts'),
      "export default { appId: 'sa.amigurumi.patterns' };",
    );
    mkdirSync(join(mobile, 'native', 'android'), { recursive: true });
    for (const name of ['ContentProtectionPlugin', 'TextToSpeechPlugin']) {
      writeFileSync(
        join(mobile, 'native', 'android', `${name}.java`),
        `package x.y;\n\npublic class ${name} {}\n`,
      );
    }
    const main = join(mobile, 'android', 'app', 'src', 'main');
    const javaDir = join(main, 'java', 'sa', 'amigurumi', 'patterns');
    mkdirSync(javaDir, { recursive: true });
    writeFileSync(join(javaDir, 'MainActivity.java'), EMPTY);
    writeFileSync(
      join(main, 'AndroidManifest.xml'),
      '<manifest>\n    <application>\n    </application>\n</manifest>\n',
    );

    const first = prepare(mobile);
    expect(first.changed).toHaveLength(4);
    expect(readFileSync(join(javaDir, 'TextToSpeechPlugin.java'), 'utf8')).toContain(
      'package sa.amigurumi.patterns;',
    );
    expect(readFileSync(join(javaDir, 'MainActivity.java'), 'utf8')).toContain(
      'registerPlugin(TextToSpeechPlugin.class);',
    );
    expect(readFileSync(join(main, 'AndroidManifest.xml'), 'utf8')).toContain('TTS_SERVICE');
    expect(prepare(mobile).changed).toEqual([]);
  });
});

describe('TextToSpeechPlugin.java source guards (these do not prove it works: only a device does)', () => {
  const source = readFileSync(
    join(import.meta.dirname, '..', '..', 'native', 'android', 'TextToSpeechPlugin.java'),
    'utf8',
  );

  it('is the NativeTts plugin with the agreed methods', () => {
    expect(source).toContain('@CapacitorPlugin(name = "NativeTts")');
    for (const method of [
      'getStatus',
      'getVoices',
      'speak',
      'stop',
      'pause',
      'resume',
      'setRate',
      'openInstallData',
    ]) {
      expect(source).toMatch(new RegExp(`@PluginMethod\\s+public void ${method}\\(`));
    }
  });

  it('reports the agreed events', () => {
    for (const event of ['ttsStart', 'ttsRange', 'ttsDone', 'ttsError', 'ttsInterrupted']) {
      expect(source).toContain(`"${event}"`);
    }
    expect(source).toContain('onRangeStart');
  });

  it('checks the language, chunks long text, asks for audio focus and cleans up', () => {
    expect(source).toContain('isLanguageAvailable');
    expect(source).toContain('LANG_MISSING_DATA');
    expect(source).toContain('getMaxSpeechInputLength');
    expect(source).toContain('AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK');
    expect(source).toContain('ACTION_INSTALL_TTS_DATA');
    expect(source).toContain('com.android.settings.TTS_SETTINGS');
    expect(source).toContain('FLAG_ACTIVITY_NEW_TASK');
    expect(source).toMatch(/handleOnDestroy/);
    expect(source).toContain('shutdown()');
    expect(source).toContain('ACTION_AUDIO_BECOMING_NOISY');
  });

  it('refuses to speak in another language when the requested one is not usable', () => {
    expect(source).toContain('call.reject("MISSING_DATA")');
    expect(source).toContain('call.reject("NOT_SUPPORTED")');
  });
});
