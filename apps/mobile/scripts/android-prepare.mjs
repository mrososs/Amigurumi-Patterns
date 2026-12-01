// Prepares the generated Android project for the app's native plugins. Plain Node, no dependencies, safe to run repeatedly.
//
//   1. pnpm --filter @amigurumi/mobile build          (creates dist/)
//   2. npx cap add android                            (once; creates apps/mobile/android)
//   3. node apps/mobile/scripts/android-prepare.mjs   (this file; run again after every `cap add`/`cap sync` if in doubt)
//   4. npx cap sync android, then build the APK with Gradle
//
// What it does (all idempotent):
//   - copies every plugin in native/android/ (ContentProtectionPlugin, TextToSpeechPlugin, SecureSessionPlugin) into
//     android/app/src/main/java/<appId as path>/ (the `package` line is rewritten to the appId from capacitor.config.ts);
//   - patches MainActivity (Java or Kotlin) so it calls registerPlugin(<each plugin>.class) BEFORE
//     super.onCreate(...), the Capacitor pattern for app-local plugins; creates MainActivity.java if it is missing.
//   - adds the <queries> entry for text-to-speech engines (Android 11+) to AndroidManifest.xml.
//   - warns when the manifest declares backup / data-extraction rules: they must exclude the secure session file
//     (SecureSessionPlugin stores the encrypted refresh token in SharedPreferences `amigurumi_secure_session`).
// It never touches anything else in the Android project and never runs Gradle.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PLUGIN_CLASS = 'ContentProtectionPlugin';
/** Every app-local plugin in native/android/ (each is copied and registered; a class whose source is missing is skipped). */
export const PLUGIN_CLASSES = [PLUGIN_CLASS, 'TextToSpeechPlugin', 'SecureSessionPlugin'];
export const DEFAULT_APP_ID = 'sa.amigurumi.patterns';
/** The SharedPreferences file (without `.xml`) that holds the encrypted session. Backup rules must exclude it. */
export const SECURE_SESSION_PREFS = 'amigurumi_secure_session';

/** `appId: 'sa.amigurumi.patterns'` from capacitor.config.ts. */
export function readAppId(configSource) {
  const match = /appId\s*:\s*['"]([A-Za-z][A-Za-z0-9_]*(?:\.[A-Za-z][A-Za-z0-9_]*)+)['"]/.exec(
    configSource,
  );
  return match ? match[1] : null;
}

/** The plugin source with its package line set to the app's package. */
export function renderPlugin(source, appId) {
  return source.replace(/^package\s+[\w.]+\s*;/m, `package ${appId};`);
}

/** A complete MainActivity.java for Capacitor 9 (`BridgeActivity`) that registers the plugin. */
export function renderJavaMainActivity(appId, classes = PLUGIN_CLASSES) {
  const registrations = classes.map((name) => `        registerPlugin(${name}.class);`).join('\n');
  return `package ${appId};

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    public void onCreate(Bundle savedInstanceState) {
${registrations}
        super.onCreate(savedInstanceState);
    }
}
`;
}

function addImport(source, importLine, isKotlin) {
  if (source.includes(importLine)) return source;
  const line = isKotlin ? importLine : `${importLine};`;
  const pkg = /^package\s+[\w.]+;?[ \t]*\r?\n/m.exec(source);
  if (!pkg) return `${line}\n${source}`;
  const at = pkg.index + pkg[0].length;
  return `${source.slice(0, at)}\n${line}\n${source.slice(at)}`;
}

/**
 * Adds `registerPlugin(<each plugin class>)` before `super.onCreate` of an existing MainActivity.
 * Returns the new source, or the same string when every class is already registered.
 */
export function patchMainActivity(source, kind, classes = PLUGIN_CLASSES) {
  let patched = source;
  for (const name of classes) patched = patchOne(patched, kind, name);
  return patched;
}

function patchOne(source, kind, pluginClass) {
  const isKotlin = kind === 'kt';
  const registration = isKotlin
    ? `registerPlugin(${pluginClass}::class.java)`
    : `registerPlugin(${pluginClass}.class);`;
  if (source.includes(`registerPlugin(${pluginClass}`)) return source;

  // An onCreate already exists: put the registration right before its super call.
  const superCall = isKotlin
    ? /^([ \t]*)super\.onCreate\([^)]*\)[ \t]*;?/m
    : /^([ \t]*)super\.onCreate\([^)]*\)[ \t]*;/m;
  const existing = superCall.exec(source);
  if (existing) {
    const indent = existing[1];
    return `${source.slice(0, existing.index)}${indent}${registration}\n${source.slice(existing.index)}`;
  }

  // No onCreate (the generated template is an empty class): add one.
  const classHead = isKotlin
    ? /class\s+MainActivity\s*:\s*BridgeActivity\s*\(\s*\)\s*(\{)?/
    : /public\s+class\s+MainActivity\s+extends\s+BridgeActivity\s*(\{)/;
  const head = classHead.exec(source);
  if (!head) {
    throw new Error(
      'MainActivity does not look like a Capacitor BridgeActivity; register the plugin by hand (see native/android/README.md).',
    );
  }
  const method = isKotlin
    ? `    override fun onCreate(savedInstanceState: Bundle?) {
        ${registration}
        super.onCreate(savedInstanceState)
    }
`
    : `    @Override
    public void onCreate(Bundle savedInstanceState) {
        ${registration}
        super.onCreate(savedInstanceState);
    }
`;
  const after = head.index + head[0].length;
  const name = isKotlin
    ? 'class MainActivity : BridgeActivity()'
    : 'public class MainActivity extends BridgeActivity';
  const before = source.slice(0, head.index);
  const tail = source.slice(after);
  // With a body the class keeps its closing brace in `tail`; without one the brace is added here.
  const patched = head[1]
    ? `${before}${name} {\n${method}${tail}`
    : `${before}${name} {\n${method}}\n${tail}`;
  return addImport(patched, 'import android.os.Bundle', isKotlin);
}

const TTS_QUERY =
  '<queries>\n        <intent>\n            <action android:name="android.intent.action.TTS_SERVICE" />\n        </intent>\n    </queries>\n\n    ';

/**
 * Android 11+ package visibility: without this `<queries>` entry an app cannot see the installed text-to-speech engines
 * and `TextToSpeech` may fail to start. Adds it before `<application`; returns the same string when it is there already.
 */
export function patchManifest(source) {
  if (source.includes('android.intent.action.TTS_SERVICE')) return source;
  const application = /^([ \t]*)<application\b/m.exec(source);
  if (!application) return source;
  return `${source.slice(0, application.index)}${application[1]}${TTS_QUERY}${source.slice(application.index + application[1].length)}`;
}

/**
 * The manifest of a Capacitor app sets `android:allowBackup="false"` (the demo build script enforces it), so nothing is
 * backed up. If someone adds backup or data-extraction rules, the encrypted session file must be excluded from both; the
 * Keystore key never leaves the device, so a restored copy could not be read anyway, but it must not travel.
 */
export function backupRuleWarnings(manifestSource) {
  const warnings = [];
  if (/android:(dataExtractionRules|fullBackupContent)\s*=/.test(manifestSource)) {
    warnings.push(
      `AndroidManifest.xml declares backup or data-extraction rules: make sure they exclude the shared preference "${SECURE_SESSION_PREFS}" (domain="sharedpref").`,
    );
  }
  return warnings;
}

function writeIfChanged(file, content) {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return false;
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, content);
  return true;
}

/** Runs the whole preparation. `mobileDir` is apps/mobile. Returns what changed (for the console and for tests). */
export function prepare(mobileDir, log = () => undefined) {
  const androidDir = join(mobileDir, 'android');
  if (!existsSync(join(androidDir, 'app', 'src', 'main'))) {
    throw new Error(
      `No Android project at ${androidDir}. Run \`npx cap add android\` in apps/mobile first.`,
    );
  }
  const configFile = join(mobileDir, 'capacitor.config.ts');
  const appId =
    (existsSync(configFile) ? readAppId(readFileSync(configFile, 'utf8')) : null) ?? DEFAULT_APP_ID;
  const javaDir = join(androidDir, 'app', 'src', 'main', 'java', ...appId.split('.'));

  // The content-protection plugin is required (a missing source throws); the other plugins are copied and registered
  // only when their source file exists, so a partial checkout never registers a class that is not in the project.
  const sourceDir = join(mobileDir, 'native', 'android');
  const classes = PLUGIN_CLASSES.filter(
    (name) => name === PLUGIN_CLASS || existsSync(join(sourceDir, `${name}.java`)),
  );
  const changed = [];
  for (const name of classes) {
    const pluginSource = readFileSync(join(sourceDir, `${name}.java`), 'utf8');
    const pluginTarget = join(javaDir, `${name}.java`);
    if (writeIfChanged(pluginTarget, renderPlugin(pluginSource, appId))) changed.push(pluginTarget);
  }

  const javaMain = join(javaDir, 'MainActivity.java');
  const kotlinMain = join(javaDir, 'MainActivity.kt');
  if (existsSync(javaMain)) {
    if (
      writeIfChanged(javaMain, patchMainActivity(readFileSync(javaMain, 'utf8'), 'java', classes))
    )
      changed.push(javaMain);
  } else if (existsSync(kotlinMain)) {
    if (
      writeIfChanged(kotlinMain, patchMainActivity(readFileSync(kotlinMain, 'utf8'), 'kt', classes))
    )
      changed.push(kotlinMain);
  } else if (writeIfChanged(javaMain, renderJavaMainActivity(appId, classes))) {
    changed.push(javaMain);
  }

  const warnings = [];
  const manifest = join(androidDir, 'app', 'src', 'main', 'AndroidManifest.xml');
  if (existsSync(manifest)) {
    const original = readFileSync(manifest, 'utf8');
    const patched = classes.includes('TextToSpeechPlugin') ? patchManifest(original) : original;
    if (writeIfChanged(manifest, patched)) changed.push(manifest);
    if (classes.includes('SecureSessionPlugin')) warnings.push(...backupRuleWarnings(patched));
  }

  for (const file of changed) log(`updated ${file}`);
  if (changed.length === 0) log('already prepared, nothing to change');
  for (const warning of warnings) log(`WARNING: ${warning}`);
  return { appId, changed, warnings };
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  try {
    const mobileDir = resolve(dirname(fileURLToPath(import.meta.url)), '..');
    const { appId } = prepare(mobileDir, (line) => {
      console.log(line);
    });
    console.log(`Android project prepared for ${appId}. Next: npx cap sync android, then build.`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exit(1);
  }
}
