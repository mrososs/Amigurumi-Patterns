# Building the client demo APK

This produces the **client demo** APK: installable on a phone, talking to the **staging** API, signed with a **demo** key. It is separate from the future Google Play release (different application id, different key, no store listing).

|                | Demo build                                                     | Future Play release                      |
| -------------- | -------------------------------------------------------------- | ---------------------------------------- |
| Application id | `sa.amigurumi.patterns.demo`                                   | `sa.amigurumi.patterns`                  |
| Version        | `0.9.2-demo` (code 3)                                          | decided at release                       |
| API            | `https://amigurumi-api-staging.amigurumi-patterns.workers.dev` | production API                           |
| Signing        | demo keystore, kept outside the repository                     | upload key managed with Play App Signing |
| Ads, push      | not wired (placeholders hidden, no push)                       | AdMob, FCM                               |

Because the application ids differ, the demo installs **next to** (never over) a future store version.

## One command

```powershell
powershell -ExecutionPolicy Bypass -File apps\mobile\scripts\build-demo-apk.ps1
```

It runs, in order: web build in staging mode, `cap sync android`, `scripts/android-prepare.mjs` (copies the three native plugins, registers them in `MainActivity`, adds the text-to-speech `<queries>` entry to the manifest), `scripts/android-brand.mjs` (name, icons, splash, demo id suffix, signing hook, no backups), `gradlew assembleRelease`, then copies the APK to `client-demo\Amigurumi-Client-Demo.apk` and prints its size and SHA-256.

## Prerequisites (all outside the repository)

| Item              | Where the script looks                               | Notes                                                                                                                                                                |
| ----------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JDK 21            | `D:\tools\jdk21`                                     | Temurin 21                                                                                                                                                           |
| Android SDK       | `D:\tools\android-sdk`                               | platform 37, build-tools 37.0.0, cmdline-tools, platform-tools, licences accepted                                                                                    |
| Signing file      | `D:\tools\keys\demo-signing.env`                     | defines `AMG_KEYSTORE`, `AMG_KEYSTORE_PASSWORD`, `AMG_KEY_ALIAS`, `AMG_KEY_PASSWORD`. **Never committed.** The keystore itself is `D:\tools\keys\amigurumi-demo.jks` |
| Short temp folder | `D:\tools\tmp`                                       | created by the script, see below                                                                                                                                     |
| Brand files       | `assets-private\brand\mascot.png`, `wordmark-ar.png` | git-ignored, client-owned; without them the default Capacitor icon is kept                                                                                           |

Pass `-ToolsDir` to use another location. Keep a copy of the keystore and its passwords somewhere safe: an APK signed with a different key cannot be installed over this one (the phone refuses the update).

## Known pitfall: "Unable to establish loopback connection"

On Windows, when the user name makes the temp folder an 8.3 short path (for example `C:\Users\NAME~1\AppData\Local\Temp`), JDK 21 cannot create its NIO selector pipe (a Unix-domain socket in the temp folder) and Gradle fails before compiling anything. A bare `Selector.open()` reproduces it. The script sets `JAVA_TOOL_OPTIONS=-Djdk.net.unixdomain.tmpdir=<ToolsDir>\tmp`, which fixes it for Gradle, its forked daemon and the Kotlin daemon. If you run Gradle by hand, set the same variable.

## What is in the APK

- the staging web bundle with **only** `brand/` and `onboarding/` images (`MOBILE_RELEASE_BUILD=1` stops the build from copying the private photo folder), no source maps
- plugins `ContentProtection` (FLAG_SECURE), `NativeTts` (Android TextToSpeech) and `SecureSession` (refresh token in Keystore-backed storage, so the reader stays signed in after the app is closed; not verified on a device, see `NATIVE-SECURE-SESSION.md`)
- permission `INTERNET` only; backups disabled; cleartext traffic not allowed (target SDK 37)
- no content: patterns, photographs and categories are fetched from the staging API when the app runs

## Checking a build

```powershell
$bt = 'D:\tools\android-sdk\build-tools\37.0.0'
& "$bt\aapt2.exe" dump badging client-demo\Amigurumi-Client-Demo.apk | Select-String '^package:'
& "$bt\apksigner.bat" verify --print-certs client-demo\Amigurumi-Client-Demo.apk
```

## What has NOT been verified on a device

Everything native. No emulator can run on the development machine (hardware virtualisation is switched off in its firmware) and no phone was attached, so screenshot protection, the voice reader, the splash screen, the icon and the real WebView rendering have **not** been run on Android. See `client-demo/FEATURE-STATUS.md` and the 12-step and 26-step checklists in `NATIVE-CONTENT-PROTECTION.md` and `NATIVE-TEXT-TO-SPEECH.md`.
