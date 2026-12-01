/* global document, Image -- these run inside the browser page (page.evaluate), not in Node */
// Renders the three Arabic client guides (client-demo/guides/*.html) to PDF with Microsoft Edge (correct Arabic shaping
// and right-to-left layout), embedding compressed screenshots.
//
//   node scripts/build-guide-pdfs.mjs --shots <client-demo/screenshots> --out <folder> --version 0.9.1-demo --size "8.7 MB" \
//        --dashboard https://amigurumi-admin-staging.amigurumi-patterns.workers.dev
//
// A <figure data-shot="mobile/NAME"> is replaced by screenshots/mobile-ar/NN-NAME.png, and "dashboard/NAME" by
// screenshots/dashboard/ar-NN-NAME.png. A missing screenshot is an error: no guide goes out with an empty picture.
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from '@playwright/test';

const arg = (name, fallback) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : fallback;
};
const root = resolve(import.meta.dirname, '../../..');
const shots = resolve(arg('shots', join(root, 'client-demo/screenshots')));
const out = resolve(arg('out', join(root, 'client-demo/pdf')));
const VERSION = arg('version', '0.9.1-demo');
const SIZE = arg('size', '9 MB');
const DASHBOARD = arg(
  'dashboard',
  'https://amigurumi-admin-staging.amigurumi-patterns.workers.dev',
);
mkdirSync(out, { recursive: true });

const CSS = `
@page { size: A4; margin: 16mm 15mm 18mm; }
* { box-sizing: border-box; }
html { direction: rtl; }
body { font-family: 'Segoe UI', 'Tahoma', 'Arial', sans-serif; font-size: 12.5pt; line-height: 1.85; color: #2b1f1e; margin: 0; }
h1 { font-size: 24pt; color: #b3124f; margin: 0 0 6mm; line-height: 1.4; border-bottom: 3px solid #f6c9d8; padding-bottom: 3mm; }
h2 { font-size: 16pt; color: #7a0c36; margin: 9mm 0 3mm; page-break-after: avoid; }
p, li { margin: 0 0 2mm; }
ul, ol { margin: 0 0 4mm; padding-inline-start: 7mm; }
.lead { font-size: 13.5pt; color: #4a3a38; }
.small { font-size: 10.5pt; color: #6a5a58; }
.ltr { direction: ltr; unicode-bidi: embed; font-family: 'Consolas', 'Segoe UI', monospace; font-size: 11pt; }
.box { background: #fdf0f4; border: 1px solid #f1b9cc; border-radius: 3mm; padding: 4mm 5mm; margin: 4mm 0; }
.note { background: #fff7e6; border: 1px solid #f0d48a; border-radius: 3mm; padding: 4mm 5mm; margin: 5mm 0; }
table { width: 100%; border-collapse: collapse; margin: 3mm 0 5mm; font-size: 11.5pt; page-break-inside: auto; }
th, td { border: 1px solid #e4d3d0; padding: 2.2mm 3mm; text-align: start; vertical-align: top; }
th { background: #fbe6ed; color: #7a0c36; }
tr { page-break-inside: avoid; }
table.check td:last-child { width: 28mm; }
figure { margin: 4mm auto 6mm; text-align: center; page-break-inside: avoid; }
figure img { border: 1px solid #e4d3d0; border-radius: 2mm; }
figure.phone img { max-height: 118mm; }
figure.wide img { width: 100%; }
figcaption { font-size: 10pt; color: #6a5a58; margin-top: 1.5mm; }
.footer { font-size: 8pt; color: #888; width: 100%; text-align: center; }
`;

function findShot(kind, name) {
  const dir = kind === 'mobile' ? join(shots, 'mobile-ar') : join(shots, 'dashboard');
  if (!existsSync(dir)) throw new Error(`screenshot folder missing: ${dir}`);
  const pattern =
    kind === 'mobile' ? new RegExp(`^\\d+-${name}\\.png$`) : new RegExp(`^ar-\\d+-${name}\\.png$`);
  const file = readdirSync(dir).find((f) => pattern.test(f));
  if (!file) throw new Error(`no ${kind} screenshot named "${name}" in ${dir}`);
  return join(dir, file);
}

const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL ?? 'msedge' });
const context = await browser.newContext({ locale: 'ar-SA' });

/** PNG -> small JPEG data URL (keeps the PDFs a few MB). */
async function compress(file, maxWidth) {
  const page = await context.newPage();
  const data = readFileSync(file).toString('base64');
  const url = await page.evaluate(
    async ({ data, maxWidth }) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const scale = Math.min(1, maxWidth / img.naturalWidth);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.naturalWidth * scale);
      canvas.height = Math.round(img.naturalHeight * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      return canvas.toDataURL('image/jpeg', 0.82);
    },
    { data, maxWidth },
  );
  await page.close();
  return url;
}

for (const name of [
  'APK-INSTALLATION-GUIDE-AR',
  'CLIENT-USER-GUIDE-AR',
  'ADMIN-DASHBOARD-GUIDE-AR',
]) {
  let body = readFileSync(join(root, 'client-demo/guides', `${name}.html`), 'utf8')
    .replaceAll('{{VERSION}}', VERSION)
    .replaceAll('{{SIZE}}', SIZE)
    .replaceAll('{{DASHBOARD_URL}}', DASHBOARD);

  const figures = [
    ...body.matchAll(
      /<figure data-shot="(mobile|dashboard)\/([^"]+)" data-caption="([^"]*)"><\/figure>/g,
    ),
  ];
  for (const [whole, kind, shot, caption] of figures) {
    const url = await compress(findShot(kind, shot), kind === 'mobile' ? 380 : 1100);
    body = body.replace(
      whole,
      `<figure class="${kind === 'mobile' ? 'phone' : 'wide'}"><img src="${url}" alt="${caption}"><figcaption>${caption}</figcaption></figure>`,
    );
  }

  const html = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${name}</title><style>${CSS}</style></head><body>${body}</body></html>`;
  const page = await context.newPage();
  await page.setContent(html, { waitUntil: 'load' });
  await page.evaluate(() => document.fonts.ready);
  const file = join(out, `${name}.pdf`);
  await page.pdf({
    path: file,
    format: 'A4',
    printBackground: true,
    displayHeaderFooter: true,
    headerTemplate: '<span></span>',
    footerTemplate: `<div class="footer" style="font-size:8px;width:100%;text-align:center;color:#888;font-family:Tahoma,Arial">باترونات أميجورومي · نسخة اختبار خاصة ${VERSION} · صفحة <span class="pageNumber"></span> من <span class="totalPages"></span></div>`,
    margin: { top: '16mm', bottom: '18mm', left: '15mm', right: '15mm' },
  });
  await page.close();
  console.log(`wrote ${file} (${String(figures.length)} screenshots)`);
}
await browser.close();
