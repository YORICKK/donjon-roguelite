// Captures et statistiques de rendu du donjon, biome par biome, en paysage téléphone (tactile) et sur ordinateur.
//   node tools/scenery.mjs <dossier de sortie> [préfixe]   (LEVELS=1,3 pour certains biomes, ROOM=1 pour la 2e salle)
// Écrit <préfixe>_<biome>_<mobile|pc>.png et affiche appels de dessin, triangles et lumières.
import { createServer } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || 'scenery-shots');
const PREFIX = process.argv[3] || 'shot';
const LEVELS = (process.env.LEVELS || '1,2,3,4,5,6').split(',').map(Number);
mkdirSync(OUT, { recursive: true });

const server = await createServer({ root: ROOT, logLevel: 'error', server: { port: Number(process.env.PORT || 5177), strictPort: true } });
await server.listen();
let browser;
for (const channel of ['msedge', 'chrome', undefined]) {
  try { browser = await chromium.launch({ channel, headless: true, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }); break; } catch { /* essai suivant */ }
}
const html = '<!doctype html><html><body style="margin:0;background:#000;overflow:hidden"><canvas style="width:100vw;height:100vh;display:block"></canvas></body></html>';
const results = [];
for (const [label, opts] of [['mobile', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 1 }], ['pc', { viewport: { width: 1280, height: 720 } }]]) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => console.log('[erreur]', e.message));
  await page.goto(`http://localhost:${process.env.PORT || 5177}/tools/thumbs.html`);
  await page.evaluate((h) => { document.documentElement.innerHTML = h; }, html.replace(/^<!doctype html><html>|<\/html>$/g, ''));
  for (const lv of LEVELS) {
    const s = await page.evaluate(([id, room]) => import('/tools/scenery-page.js').then((m) => m.show(id, room)), [lv, Number(process.env.ROOM || 0)]);
    const file = path.join(OUT, `${PREFIX}_${lv}_${label}.png`);
    writeFileSync(file, await page.screenshot());
    results.push({ lv, label, calls: s.calls, tris: s.triangles, lights: s.lights, programs: s.programs });
    console.log(`niveau ${lv} ${label.padEnd(6)} appels ${s.calls}  triangles ${s.triangles}  lumières ${s.lights}  shaders ${s.programs}`);
  }
  await ctx.close();
}
writeFileSync(path.join(OUT, `${PREFIX}_stats.json`), JSON.stringify(results, null, 1));
await browser.close();
await server.close();
