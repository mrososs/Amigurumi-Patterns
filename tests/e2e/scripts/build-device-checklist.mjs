// Builds client-demo/ANDROID-DEVICE-CHECKLIST.md from the three native verification tables, so the checklist the tester
// uses is always the same text as the one in the engineering docs.
//
//   node scripts/build-device-checklist.mjs [--version 0.9.3-demo]
import { readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../../..');
const versionIndex = process.argv.indexOf('--version');
const VERSION = versionIndex > 0 ? process.argv[versionIndex + 1] : '0.9.3-demo';

/** The data rows of the first markdown table that follows `heading`, as arrays of cells. */
function tableRows(file, heading) {
  const lines = readFileSync(join(root, 'docs/development', file), 'utf8').split('\n');
  const start = lines.findIndex((l) => l.startsWith(heading));
  if (start < 0) throw new Error(`${file}: heading not found: ${heading}`);
  const rows = [];
  for (let i = start; i < lines.length; i += 1) {
    const line = lines[i] ?? '';
    if (/^\|\s*\d+\s*\|/.test(line))
      rows.push(
        line
          .split('|')
          .slice(1, -1)
          .map((c) => c.trim()),
      );
    else if (rows.length > 0 && !line.startsWith('|')) break;
  }
  if (rows.length === 0) throw new Error(`${file}: no table rows after ${heading}`);
  return rows;
}

const protection = tableRows('NATIVE-CONTENT-PROTECTION.md', '## Verification checklist');
const voice = tableRows('NATIVE-TEXT-TO-SPEECH.md', '## Verification checklist');
const session = tableRows('NATIVE-SECURE-SESSION.md', '## Verification');
const safeAreas = tableRows('ANDROID-SAFE-AREAS.md', '## Device verification checklist');
const backButton = tableRows('ANDROID-BACK-BUTTON.md', '## Device verification checklist');

const section = (title, rows, textColumn) => {
  const out = [
    `## ${title}`,
    '',
    '| # | Check | Result (PASS / FAIL / notes) |',
    '| --- | --- | --- |',
  ];
  for (const row of rows) {
    const expected = row.length >= 4 ? ` → ${row[2]}` : '';
    out.push(`| ${row[0]} | ${row[textColumn]}${expected} | |`);
  }
  return out.join('\n');
};

const md = `# Android device acceptance checklist (demo ${VERSION})

**Only part of this APK has been run on a physical phone, by the development team: one HONOR 400 (Android 16, WebView 157).** There:
status bar and bottom navigation layout, the Back button and the double-press exit, tab screens and the screenshot block in the reader.
An Android 15 emulator added staying signed in, the keyboard and the English voice reader. Everything else, and everything that depends
on your own phone, its Android System WebView, voices and navigation mode, is for you to confirm. Mark each row PASS, FAIL or a short
note, and send the filled copy back.

Record once: phone model, Android version, installed text-to-speech engine and voices (Arabic, English), screen-lock type,
date, tester.

## 0. Start here: the 20-minute smoke test

| # | Check | Result |
| --- | --- | --- |
| S1 | Install \`Amigurumi-Client-Demo.apk\` (over the previous demo build if you have one). The icon and the name (Arabic: باترونات أميجورومي) are right and the splash shows | |
| S2 | Sign in with the demo reader account. The Home screen shows real patterns with photographs, no broken images | |
| S3 | Open a pattern in Arabic and one in English: headings, rows, step photographs, designer credit and source link are shown | |
| S4 | **Take a screenshot inside a pattern: it must be blocked.** Go back to Home: a screenshot works again | |
| S5 | **Open the recent-apps screen while a pattern is open: the thumbnail must be blank** | |
| S6 | Listen (voice reader) to an Arabic pattern, then an English one: play, pause, resume, next paragraph, speed | |
| S7 | Highlight a sentence and add a sticky note; they survive closing and reopening the app | |
| S8 | Create notes in "My Notebook" (a delivery note and a shopping list); they survive closing and reopening the app | |
| S9 | **Force-close the app and reopen it: you are still signed in** | |
| S10 | Turn on airplane mode, reopen: a clear offline message, you are not signed out; turn it off and retry: it works | |
| S11 | Save a pattern to favourites; it is in Library after a restart | |
| S12 | Sign out, sign in as another account (or create one): none of the first account's notes or favourites appear | |
| S13 | Publish a change from the dashboard and see it in the app after pulling down to refresh, without reinstalling | |
| S14 | **Nothing touches the status bar** (clock, battery) on Home, Explore and a pattern; the bottom tab bar is compact (about the height of a normal app bar) and the last item of each list can be scrolled above it | |
| S15 | **Android Back button**: from a pattern it returns to the previous screen; from Explore, Library, Notes or Profile it goes to Home; on Home the first press shows "Press back again to exit" and a second press within 2 seconds exits | |

${section('A. Screenshot and screen-recording protection (12 steps)', protection, 1)}

${section('B. Voice reader: Android text-to-speech (26 steps)', voice, 1)}

${section('C. Secure session: staying signed in (21 steps)', session, 1)}

${section('D. Status bar, safe areas and bottom navigation (15 checks)', safeAreas, 1)}

${section('E. Android Back button (37 checks)', backButton, 1)}

## What to send back

The filled checklist, the device and Android version, and for every FAIL: what you did, what you expected, what happened, and a
screen recording or photo of the phone (not of a protected pattern). A FAIL on rows S4, S5, S9, S14, S15 or A1 to A10 is the first
priority.
`;

writeFileSync(join(root, 'client-demo/ANDROID-DEVICE-CHECKLIST.md'), md);
console.log(
  `wrote client-demo/ANDROID-DEVICE-CHECKLIST.md: ${String(protection.length)} + ${String(voice.length)} + ${String(session.length)} device checks plus 15 smoke rows`,
);
