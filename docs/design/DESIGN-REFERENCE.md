# Design reference

**Source of truth:** the Claude design canvas _"Amigurumi: Complete Product Design & Visual Identity"_
<https://claude.ai/artifact/Hn6MpB4GW2gpJhcdwRtRCD>. Do not redesign; implement it.

Client references: <https://www.arabamigurumi.com/> · <https://www.amigurumiworld.org/> · <https://www.arabamigurumi.com/2025/09/blog-post_27.html>

## Board index (canvas file → what it defines)

| Board                                                                  | Content                                                                         |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `S00-direction`                                                        | research and visual direction ("Soft Editorial Craft")                          |
| `S01a-brand` … `S01g-components-c`                                     | brand, colour, type, layout and icons, components A/B/C                         |
| `MAR-01…30`                                                            | 30 mobile screens, Arabic RTL                                                   |
| `MEN-01…30`                                                            | the same 30 screens, English LTR                                                |
| `S04-reader-experience`                                                | reader overview                                                                 |
| `DAR-01…12`, `DAR-03b`, `DAR-04b`                                      | dashboard, Arabic (incl. delete and publish confirmations)                      |
| `DEN-01…12`, `DEN-03b`, `DEN-04b`                                      | dashboard, English                                                              |
| `S06-flows`, `S07-states`, `S08a-handoff`, `S08b-assets`, `S09-review` | flows, responsive and states, developer hand-off, image sources, quality review |

Mobile screens: 01 Splash · 02–04 Onboarding · 05 Login · 06 Register · 07 Forgot · 08 Reset · 09 Home · 10 Explore · 11 Results ·
12 Category · 13–15 Reader (start / middle / end) · 16 Contents · 17 Select & highlight · 18 Add note · 19 Edit note ·
20 Pattern notes · 21 Voice mini-player · 22 Voice expanded · 23 Appearance · 24 Library · 25 My notes · 26 Reminders ·
27 Notifications · 28 Profile · 29 Edit profile · 30 Settings.

## Tokens (extracted from boards S01b–S01d and S08a)

### Colour: one raspberry accent on warm paper. Same token names across themes.

| Token                       | Light                 | Dark         | Sepia        |
| --------------------------- | --------------------- | ------------ | ------------ |
| `--ag-bg`                   | `#FBF6F0`             | `#1B1415`    | `#F3E7D0`    |
| `--ag-surf`                 | `#FFFFFF`             | `#251C1E`    | `#FAF1DE`    |
| `--ag-sunk`                 | `#F4EAE1`             | `#150F10`    | `#EADBBE`    |
| `--ag-ink`                  | `#2B1F1E`             | `#F6ECE7`    | `#43331F`    |
| `--ag-ink2`                 | `#5E4A47`             | `#D2C1BA`    | `#6B5638`    |
| `--ag-mut`                  | `#76615B`             | `#A8978F`    | `#6F5B3E`    |
| `--ag-line`                 | `#EADFD6`             | `#3B2D30`    | `#DCCBA8`    |
| `--ag-line2`                | `#D8C9BE`             | (from board) | (from board) |
| `--ag-pri`                  | `#D81B60`             | `#F06292`    | `#B5294F`    |
| `--ag-pri-d`                | `#AD1457`             | `#F48FB1`    | `#8F1F3E`    |
| `--ag-onpri`                | `#FFFFFF`             | (from board) | (from board) |
| `--ag-soft`                 | `#FDE4EA`             | `#3A222B`    | `#F3D9CF`    |
| `--ag-sage` / `--ag-sage-t` | `#E3EDE5` / `#3F6350` | `#24342B`    | `#DDE3C8`    |
| `--ag-apr` / `--ag-apr-t`   | `#FCE8D8` / `#9A4F1C` | `#3B2B20`    | `#F0DCBB`    |

Highlight / note colours: yellow `#FBE38E`, pink `#F8B9C8`, green `#B8DBC1`, blue `#B9D3EE`, lilac `#D9C8F0` (deep tints in dark).
Semantic: success `#3F7D58`, warning `#B7791F`, error `#C0392B`, info `#4F7396`.
Contrast targets from the board: ink on bg 14.8:1, ink2 7.7:1, muted 5.4:1, on-primary 4.9:1, primary on bg 4.6:1 (AA).

Values marked "(from board)" are read from the canvas when the `design-tokens` package is built; do not guess them.

### Typography

|                  | English (LTR)                                          | Arabic (RTL)                                        |
| ---------------- | ------------------------------------------------------ | --------------------------------------------------- |
| Families         | Fraunces (display), Manrope (UI), Newsreader (reading) | Alexandria (display/UI), Noto Sans Arabic (reading) |
| Display          | 40 / 600                                               | 34 / 600                                            |
| H1 article title | 30 / 600                                               | 26 / 600                                            |
| H2 section       | 22 / 600                                               | 20 / 600                                            |
| UI title         | 17 / 700                                               | (same step)                                         |
| UI body          | 15 / 500                                               |                                                     |
| Reading body     | 19 / 400, line-height 1.65                             | 17.5 / 400, line-height 1.95                        |
| Caption          | 12.5 / 500                                             |                                                     |

Rules: Arabic reading text is 1.5–2px smaller at the same step with 1.95 line height; never letter-space Arabic; negative tracking only on English display;
numerals follow the language in UI chrome (Western in English, Arabic-Indic in Arabic), pattern rows keep their original digits;
reader size is user-adjustable 15–26px and line height scales with it.

### Layout

- Spacing (4px rhythm): 4, 8, 12, 16, 20, 24, 32, 40, 48. Radii: sm 8, md 12, lg 16, xl 24, pill full.
- Elevation: e0 none · e1 `0 1px 3px rgba(43,31,30,.12)` · e2 `0 6px 18px rgba(43,31,30,.14)` · e3 `0 18px 44px rgba(43,31,30,.22)`.
- Breakpoints: phone 360–430 (4 col, 20px margin, 12px gutter) · ≥600 reader column max 640 · ≥768 tablet (8 col, 32px margin) · ≥1180 dashboard (12 col, 248px sidebar).
- Touch targets 48px (8px spacing), icon 22px / stroke 1.75 (16 inline, 20 nav). Bottom nav 64px content + one system inset (explicit height, 60-72dp target); mini player 64px above nav. Safe areas: status 24, gesture 16–34.
- Reader: column max 640, 20px side padding, progress bar 3px. Ads reserve fixed height (no layout shift).
- Images: WebP, 3 sizes (480/960/1440), lazy-load, alt text required in the editor.

### Icons

`lucide-vue-next`: house, compass, library-big, user-round, search, bookmark, headphones, highlighter, sticky-note, list, a-large-small, bell, settings,
heart, share-2, lock-keyhole, clock, calendar-clock, chevron-right, x, plus, trash-2, pencil, image, play, pause, skip-forward, rotate-ccw.
No emoji, drawn dolls or vector-character placeholders. Photography only (see ASSETS.md).

### Component mapping (Ionic Vue)

Buttons/chips `ion-button`/`ion-chip` (round) · inputs `ion-input`/`ion-textarea` (outline) · bottom nav `ion-tabs` (4 tabs) · sheets `ion-modal`
breakpoints [0, .5, .9] · toasts `ion-toast` bottom · lists `ion-list` + virtual scroll · reader `ion-content` + shared article renderer (single scroll) ·
`dir="rtl"` on `<html>`, logical CSS properties only · themes via `data-theme` on `<html>`.

### Native content protection (later task, Android only)

`FLAG_SECURE` while a protected pattern is open; blank the recents preview; disable system text-selection copy while keeping highlight/note on a custom
selection layer; share sheet sends a link, never the text. Communicate as _deterrence_: it cannot be guaranteed on rooted or mirrored devices.
