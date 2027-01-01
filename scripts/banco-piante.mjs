/**
 * Dà un voto a chi legge le piantine su tante piante inventate e disegna i casi peggiori.
 * Uso: node scripts/banco-piante.mjs [quante=45] [da=0]   (da = salta le prime: serve a provare piante mai viste)
 * Il foglio con gli errori finisce in una cartella temporanea; con Playwright diventa anche un'immagine.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';

const [quante = '45', da = '0'] = process.argv.slice(2);
const cartella = mkdtempSync(join(tmpdir(), 'banco-piante-'));
const parti = Math.max(1, availableParallelism() - 1);
await Promise.all(Array.from({ length: parti }, (_, i) => new Promise((fatto) => {
  const p = spawn('npx', ['vitest', 'run', 'tests/banco-piante.test.ts'], { env: { ...process.env, BANCO: quante, DA: da, PARTE: `${i}/${parti}`, ESITI: join(cartella, 'e') } });
  let testo = '';
  p.stdout.on('data', (d) => (testo += d));
  p.on('close', (codice) => { if (codice) { console.error(testo); process.exitCode = 1; } fatto(); });
})));
const esiti = readdirSync(cartella).flatMap((f) => JSON.parse(readFileSync(join(cartella, f), 'utf8')));
const media = (e, i) => (e.reduce((s, x) => s + x.voti[i], 0) / (e.length || 1)).toFixed(3);
for (const s of ['pieno', 'doppia', 'marcata', 'catasto', 'schizzo', '']) {
  const e = esiti.filter((x) => x.stile.includes(s));
  console.log((s || 'TUTTI').padEnd(8), e.length, `stanze ${media(e, 0)} aperture ${media(e, 1)} angoli ${media(e, 2)}`, `| perfette ${e.filter((x) => x.voti[0] > 0.9 && x.voti[1] > 0.99).length}`);
}
const quadro = (x, k, c) => `<polygon points="${x[k].map(([a, b]) => `${a * x.w},${b * x.h}`).join(' ')}" fill="none" stroke="${c}" stroke-width="5"/>`;
const pianta = (x, k) => `<svg width="290" height="215" viewBox="${-x.box[0] / 2 - 0.2} ${-x.box[1] / 2 - 0.2} ${x.box[0] + 0.4} ${x.box[1] + 0.4}">${x[k]}</svg>`;
const peggio = esiti.filter((x) => x.px).sort((a, b) => 2 * a.voti[0] + a.voti[1] + a.voti[2] - (2 * b.voti[0] + b.voti[1] + b.voti[2])).slice(0, 10);
const file = join(cartella, 'foglio.html');
writeFileSync(file, `<meta charset="utf-8"><body style="margin:0;font:12px sans-serif;columns:2;width:1960px">${peggio.map((x) => `<div style="display:flex;border-bottom:1px solid #999"><svg width="290" height="215" viewBox="0 0 ${x.w} ${x.h}"><foreignObject width="${x.w}" height="${x.h}"><canvas width="${x.w}" height="${x.h}" data-px="${x.px}"></canvas></foreignObject>${quadro(x, 'veri', '#0a0')}${quadro(x, 'proposti', '#f00')}</svg>${pianta(x, 'vero')}${pianta(x, 'letto')}<small>${x.seme} ${x.stile}<br>${x.voti.map((v) => v.toFixed(2)).join(' ')}</small></div>`).join('')}
<script>for (const c of document.querySelectorAll('canvas')) { const s = atob(c.dataset.px), x = c.getContext('2d'), d = x.createImageData(c.width, c.height); for (let i = 0; i < s.length; i++) { const v = s.charCodeAt(i); d.data.set([v, v, v, 255], i * 4); } x.putImageData(d, 0, 0); }</script>`);
console.log('foto (verde = angoli veri, rosso = trovati) · pianta vera · pianta letta:\n' + file);
try {
  const { chromium } = createRequire(import.meta.url)('playwright');
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1960, height: 1100 } });
  await p.goto(`file://${file}`);
  await p.screenshot({ path: file.replace('.html', '.png') });
  await b.close();
  console.log(file.replace('.html', '.png'));
} catch { /* senza Playwright si apre il foglio nel browser */ }
