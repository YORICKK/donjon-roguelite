// Génère les vignettes du mode Maître du donjon à partir des modèles Blender du jeu :
//   node tools/thumbs.mjs  -> public/icons/dm/<id>.webp (+ planche de contrôle dans tools/thumbs-sheet.png si --sheet)
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'public/icons/dm');
mkdirSync(OUT, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: 5176, strictPort: true } });
await server.listen();
let browser;
for (const channel of ['msedge', 'chrome', undefined]) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }); break; } catch { /* essai suivant */ }
}
const page = await browser.newPage();
page.on('console', (m) => { if (m.type() !== 'debug') console.log('[page]', m.text()); });
page.on('pageerror', (e) => console.log('[erreur]', e.message));
await page.goto('http://localhost:5176/tools/thumbs.html');
const thumbs = await page.evaluate(async () => {
  const m = await import('/tools/thumbs-page.js');
  return m.renderThumbs(m.subjects());
});
for (const [k, url] of Object.entries(thumbs)) {
  const file = k.startsWith('portrait_') ? path.join(ROOT, 'public/portraits', `${k.slice(9)}.png`) : path.join(OUT, `${k}.webp`);
  writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
}
console.log(`${Object.keys(thumbs).length} vignettes -> public/icons/dm`);
if (process.argv.includes('--sheet')) {
  const html = Object.keys(thumbs).map((k) => `<figure><img src="/icons/dm/${k}.webp"><figcaption>${k}</figcaption></figure>`).join('');
  await page.setViewportSize({ width: 1260, height: 900 });
  await page.evaluate((h) => { document.body.outerHTML = h; }, `<body style="background:#2a2230;color:#ddd;font:11px sans-serif;display:flex;flex-wrap:wrap;gap:4px;margin:4px"><style>figure{margin:0;width:120px;text-align:center}img{width:120px;height:120px;background:#3a3040}</style>${html}</body>`);
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.argv[process.argv.indexOf('--sheet') + 1] || 'thumbs-sheet.png', fullPage: true });
}
await browser.close();
await server.close();
