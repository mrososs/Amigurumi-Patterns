import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  patchMainActivity,
  prepare,
  readAppId,
  renderJavaMainActivity,
  renderPlugin,
} from '../../scripts/android-prepare.mjs';

const GENERATED_JAVA = `package sa.amigurumi.patterns;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {}
`;

const WITH_ON_CREATE = `package sa.amigurumi.patterns;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
    }
}
`;

const GENERATED_KOTLIN = `package sa.amigurumi.patterns

import com.getcapacitor.BridgeActivity

class MainActivity : BridgeActivity()
`;

const register = 'registerPlugin(ContentProtectionPlugin.class);';

describe('MainActivity patching', () => {
  it('adds an onCreate that registers the plugin BEFORE super.onCreate to the empty generated class', () => {
    const patched = patchMainActivity(GENERATED_JAVA, 'java');
    expect(patched).toContain('import android.os.Bundle;');
    expect(patched.indexOf(register)).toBeGreaterThan(-1);
    expect(patched.indexOf(register)).toBeLessThan(
      patched.indexOf('super.onCreate(savedInstanceState);'),
    );
    expect(patched).toContain('public class MainActivity extends BridgeActivity {');
  });

  it('puts the registration before the super call of an existing onCreate', () => {
    const patched = patchMainActivity(WITH_ON_CREATE, 'java');
    expect(patched.indexOf(register)).toBeLessThan(patched.indexOf('super.onCreate'));
    expect(patched.match(/import android\.os\.Bundle;/g)).toHaveLength(1);
  });

  it('is idempotent', () => {
    const once = patchMainActivity(GENERATED_JAVA, 'java');
    expect(patchMainActivity(once, 'java')).toBe(once);
    const twice = patchMainActivity(WITH_ON_CREATE, 'java');
    expect(patchMainActivity(twice, 'java')).toBe(twice);
  });

  it('handles a Kotlin MainActivity', () => {
    const patched = patchMainActivity(GENERATED_KOTLIN, 'kt');
    expect(patched).toContain('registerPlugin(ContentProtectionPlugin::class.java)');
    expect(patched.indexOf('registerPlugin')).toBeLessThan(patched.indexOf('super.onCreate'));
    expect(patched).toContain('import android.os.Bundle');
    expect(patchMainActivity(patched, 'kt')).toBe(patched);
  });

  it('refuses a class that is not a Capacitor BridgeActivity instead of guessing', () => {
    expect(() => patchMainActivity('public class MainActivity {}', 'java')).toThrow(
      /BridgeActivity/,
    );
  });

  it('generates a complete MainActivity for the app id', () => {
    const source = renderJavaMainActivity('sa.amigurumi.patterns');
    expect(source).toContain('package sa.amigurumi.patterns;');
    expect(source.indexOf(register)).toBeLessThan(source.indexOf('super.onCreate'));
  });
});

describe('plugin source and app id', () => {
  it('reads the app id from the Capacitor config and rewrites the package line', () => {
    expect(readAppId("const config = { appId: 'sa.amigurumi.patterns', appName: 'x' }")).toBe(
      'sa.amigurumi.patterns',
    );
    expect(readAppId('const config = {}')).toBeNull();
    expect(renderPlugin('package a.b;\n\nclass X {}', 'sa.x.y')).toBe(
      'package sa.x.y;\n\nclass X {}',
    );
  });

  it('ships a plugin that sets and reads FLAG_SECURE for real', () => {
    const source = readFileSync(
      join(import.meta.dirname, '..', '..', 'native', 'android', 'ContentProtectionPlugin.java'),
      'utf8',
    );
    expect(source).toContain('@CapacitorPlugin(name = "ContentProtection")');
    expect(source).toContain('FLAG_SECURE');
    expect(source).toContain('setRecentsScreenshotEnabled');
    // getState reads the window attributes, never a remembered value
    expect(source).toMatch(/getAttributes\(\)\.flags/);
    expect(source).toMatch(/handleOnResume/);
    expect(source).toMatch(/handleOnStart/);
    for (const method of ['enable', 'disable', 'getState']) {
      expect(source).toMatch(new RegExp(`@PluginMethod\\s+public void ${method}\\(`));
    }
  });
});

describe('prepare (against a fake generated Android project)', () => {
  const dirs: string[] = [];
  afterEach(() => {
    for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  });

  function project(mainActivity: string | null): string {
    const mobile = mkdtempSync(join(tmpdir(), 'amigurumi-prepare-'));
    dirs.push(mobile);
    writeFileSync(
      join(mobile, 'capacitor.config.ts'),
      "export default { appId: 'sa.amigurumi.patterns' };",
    );
    mkdirSync(join(mobile, 'native', 'android'), { recursive: true });
    writeFileSync(
      join(mobile, 'native', 'android', 'ContentProtectionPlugin.java'),
      'package sa.amigurumi.patterns;\n\npublic class ContentProtectionPlugin {}\n',
    );
    const javaDir = join(
      mobile,
      'android',
      'app',
      'src',
      'main',
      'java',
      'sa',
      'amigurumi',
      'patterns',
    );
    mkdirSync(javaDir, { recursive: true });
    if (mainActivity !== null) writeFileSync(join(javaDir, 'MainActivity.java'), mainActivity);
    return mobile;
  }
  const javaDir = (mobile: string) =>
    join(mobile, 'android', 'app', 'src', 'main', 'java', 'sa', 'amigurumi', 'patterns');

  it('copies the plugin, patches MainActivity, and changes nothing on the second run', () => {
    const mobile = project(GENERATED_JAVA);
    const first = prepare(mobile);
    expect(first.changed).toHaveLength(2);
    expect(readFileSync(join(javaDir(mobile), 'ContentProtectionPlugin.java'), 'utf8')).toContain(
      'package sa.amigurumi.patterns;',
    );
    const main = readFileSync(join(javaDir(mobile), 'MainActivity.java'), 'utf8');
    expect(main).toContain(register);

    const second = prepare(mobile);
    expect(second.changed).toEqual([]);
    expect(readFileSync(join(javaDir(mobile), 'MainActivity.java'), 'utf8')).toBe(main);
  });

  it('creates MainActivity when the project has none', () => {
    const mobile = project(null);
    prepare(mobile);
    expect(readFileSync(join(javaDir(mobile), 'MainActivity.java'), 'utf8')).toContain(register);
  });

  it('explains what to do when the Android project does not exist yet', () => {
    const mobile = mkdtempSync(join(tmpdir(), 'amigurumi-prepare-'));
    dirs.push(mobile);
    expect(() => prepare(mobile)).toThrow(/cap add android/);
  });
});
