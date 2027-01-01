import { writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { pezzi, type Piano } from '../src/lib/piano';
import { prova } from './piante-finte';

const quante = Number(process.env.BANCO) || 10;
const [parte, parti] = (process.env.PARTE ?? '0/1').split('/').map(Number);

it('legge bene piantine inventate di ogni stile', () => {
  const esiti = Array.from({ length: quante }, (_, i) => i + 1 + (Number(process.env.DA) || 0)).filter((i) => i % parti === parte).map(prova);
  const media = (e: typeof esiti, k: 'stanze' | 'aperture' | 'angoli') => e.reduce((s, x) => s + x[k], 0) / (e.length || 1);
  if (process.env.BANCO) {
    const svg = (p: Piano) => pezzi(p).map((z) => `<rect x="${-z.l / 2}" y="${-z.p / 2}" width="${z.l}" height="${z.p}" transform="translate(${z.x} ${z.z}) rotate(${-z.r})" fill="${{ pieno: '#0f2138', porta: '#e0a030', varco: '#8c8', finestra: '#4aa3df' }[z.tipo]}"/>`).join('');
    const peggio = esiti.sort((x, y) => x.stanze * 2 + x.aperture + x.angoli - (y.stanze * 2 + y.aperture + y.angoli));
    writeFileSync(`${process.env.ESITI}-${parte}.json`, JSON.stringify(peggio.map((e) => ({ seme: e.seme, stile: e.stile, pulita: e.pulita, voti: [e.stanze, e.aperture, e.angoli], disegni: e.disegni, w: e.img.w, h: e.img.h, veri: e.veri, proposti: e.proposti, box: [e.vero.l, e.vero.p], vero: svg(e.vero), letto: svg(e.letto), ...(peggio.indexOf(e) < 6 && { px: Buffer.from(e.img.px).toString('base64') }) }))));
  }
  else {
    expect(media(esiti, 'stanze')).toBeGreaterThan(0.9);
    expect(media(esiti, 'aperture')).toBeGreaterThan(0.85);
    expect(media(esiti, 'angoli')).toBeGreaterThan(0.85);
  }
}, 600_000);
