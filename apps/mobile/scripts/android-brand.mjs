// Brands the generated Android project for the CLIENT DEMO build. Idempotent. Run after `cap add android`:
//   node scripts/android-brand.mjs
//
// - demo application id suffix (".demo") and version, so the demo never collides with the future Play release
// - app name in Arabic and English, launcher icon, adaptive icon, splash (generated from the approved brand files)
// - release signing from environment variables (the demo keystore is NOT in the repository)
// - no backups of app data
//
// Brand files live in the git-ignored `assets-private/brand` folder (client-owned, not in the public repository).
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const repo = resolve(root, '../..');
const android = join(root, 'android');
const app = join(android, 'app');
const res = join(app, 'src/main/res');

if (!existsSync(android)) throw new Error('Run `pnpm exec cap add android` in apps/mobile first.');

const VERSION_NAME = process.env.AMG_VERSION_NAME ?? '0.9.3-demo';
const VERSION_CODE = process.env.AMG_VERSION_CODE ?? '4';

function edit(file, transform) {
  const before = readFileSync(file, 'utf8');
  const after = transform(before);
  if (after !== before) writeFileSync(file, after);
}

// ── Gradle: application id suffix, version, signing ─────────────────────────
edit(join(app, 'build.gradle'), (s) => {
  let out = s;
  out = out.replace(/versionCode \d+/, `versionCode ${VERSION_CODE}`);
  out = out.replace(/versionName "[^"]*"/, `versionName "${VERSION_NAME}"`);
  if (!out.includes('applicationIdSuffix')) {
    out = out.replace(
      /applicationId "sa\.amigurumi\.patterns"/,
      'applicationId "sa.amigurumi.patterns"\n        // demo build: installs next to (never over) a future Play Store release\n        // applicationIdSuffix is set on the build type below',
    );
  }
  if (!out.includes('signingConfigs')) {
    out = out.replace(
      /android \{/,
      `android {
    signingConfigs {
        demo {
            // from the environment so the keystore and its passwords never enter the repository
            def ks = System.getenv("AMG_KEYSTORE")
            if (ks) {
                storeFile file(ks)
                storePassword System.getenv("AMG_KEYSTORE_PASSWORD")
                keyAlias System.getenv("AMG_KEY_ALIAS")
                keyPassword System.getenv("AMG_KEY_PASSWORD")
            }
        }
    }`,
    );
  }
  if (!out.includes('applicationIdSuffix ".demo"')) {
    out = out.replace(
      /buildTypes \{\s*release \{/,
      `buildTypes {
        release {
            applicationIdSuffix ".demo"
            if (System.getenv("AMG_KEYSTORE")) { signingConfig signingConfigs.demo }`,
    );
  }
  out = out.replace(/minifyEnabled true/, 'minifyEnabled false');
  return out;
});

// ── Manifest: no cloud/adb backups of app data ──────────────────────────────
edit(join(app, 'src/main/AndroidManifest.xml'), (s) =>
  s.replace('android:allowBackup="true"', 'android:allowBackup="false"'),
);

// ── App name (Arabic and English) ───────────────────────────────────────────
edit(join(res, 'values/strings.xml'), (s) =>
  s
    .replace(
      /<string name="app_name">[^<]*<\/string>/,
      '<string name="app_name">Amigurumi Patterns</string>',
    )
    .replace(
      /<string name="title_activity_main">[^<]*<\/string>/,
      '<string name="title_activity_main">Amigurumi Patterns</string>',
    ),
);
mkdirSync(join(res, 'values-ar'), { recursive: true });
writeFileSync(
  join(res, 'values-ar/strings.xml'),
  `<?xml version='1.0' encoding='utf-8'?>
<resources>
    <string name="app_name">باترونات أميجورومي</string>
    <string name="title_activity_main">باترونات أميجورومي</string>
</resources>
`,
);

// ── Colours: soft icon field, splash background ─────────────────────────────
writeFileSync(
  join(res, 'values/ic_launcher_background.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="ic_launcher_background">#FDE4EA</color>
</resources>
`,
);

// ── Splash theme: paper background, mascot icon on Android 12+ ──────────────
edit(join(res, 'values/styles.xml'), (s) => {
  if (s.includes('windowSplashScreenBackground')) return s;
  return s.replace(
    /<style name="AppTheme\.NoActionBarLaunch" parent="Theme\.SplashScreen">[\s\S]*?<\/style>/,
    `<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen">
        <item name="android:background">@drawable/splash</item>
        <item name="windowSplashScreenBackground">#FBF6F0</item>
        <item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item>
        <item name="postSplashScreenTheme">@style/AppTheme.NoActionBar</item>
    </style>`,
  );
});

// ── Display cutout: content may use the short edges of a notch / punch-hole phone; env(safe-area-inset-top) then ───────
// carries the cutout height, so the app (theme/ionic.css) keeps its content clear of it. Attribute exists from API 28.
mkdirSync(join(res, 'values-v28'), { recursive: true });
writeFileSync(
  join(res, 'values-v28/styles.xml'),
  `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <style name="AppTheme.NoActionBar" parent="Theme.AppCompat.DayNight.NoActionBar">
        <item name="windowActionBar">false</item>
        <item name="windowNoTitle">true</item>
        <item name="android:background">@null</item>
        <item name="android:windowLayoutInDisplayCutoutMode">shortEdges</item>
    </style>
</resources>
`,
);

// ── Icons and splash images (System.Drawing; Windows) ───────────────────────
const brand = join(repo, 'assets-private/brand');
const mascot = join(brand, 'mascot.png');
const wordmark = join(brand, 'wordmark-ar.png');
if (!existsSync(mascot) || !existsSync(wordmark)) {
  console.warn(
    'Brand files not found in assets-private/brand: keeping the default Capacitor icon and splash.',
  );
} else if (process.platform === 'win32') {
  execFileSync(
    'powershell.exe',
    [
      '-NoProfile',
      '-ExecutionPolicy',
      'Bypass',
      '-File',
      join(root, 'scripts/android-icons.ps1'),
      '-ResDir',
      res,
      '-MascotPath',
      mascot,
      '-WordmarkPath',
      wordmark,
    ],
    { stdio: 'inherit' },
  );
} else {
  console.warn(
    'Icon generation uses Windows PowerShell; generate the icons on Windows or replace the files by hand.',
  );
}
console.log('Android project branded for the client demo.');
