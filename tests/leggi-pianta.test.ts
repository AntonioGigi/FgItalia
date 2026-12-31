import { describe, expect, it } from 'vitest';
import { disegni, leggiPianta, raddrizza } from '../src/lib/leggi-pianta';
import { Mappa } from '../src/lib/piano';

/** Un foglio con due piante a doppia linea marcata, come quelle del catasto: 40 pixel per metro */
function foglio() {
  const [w, h] = [900, 700];
  const px = new Uint8Array(w * h).fill(235);
  const riga = (x0: number, y0: number, x1: number, y1: number, s: number) => {
    for (let y = y0; y <= Math.max(y1, y0 + s - 1); y++) for (let x = x0; x <= Math.max(x1, x0 + s - 1); x++) px[y * w + x] = 25;
  };
  const cornice = (x0: number, y0: number, x1: number, y1: number) => {
    riga(x0, y0, x1, y0, 3); riga(x0, y1, x1 + 2, y1, 3); riga(x0, y0, x0, y1, 3); riga(x1, y0, x1, y1, 3);
  };
  for (const x of [100, 540]) {
    cornice(x, 120, x + 240, 520);
    cornice(x + 12, 132, x + 228, 300);
    cornice(x + 12, 308, x + 228, 508);
    // porta nel muro in mezzo: soglia sottile e lineetta che lo attraversa
    for (let y = 299; y <= 311; y++) for (let u = x + 100; u < x + 134; u++) px[y * w + u] = 235;
    riga(x + 100, 301, x + 134, 301, 1); riga(x + 100, 309, x + 134, 309, 1);
    riga(x + 98, 300, x + 98, 310, 3); riga(x + 134, 300, x + 134, 310, 3);
    riga(x + 117, 288, x + 117, 322, 1);
  }
  return { px, w, h };
}

describe('piantina a doppia linea marcata', () => {
  const img = foglio();
  const trovati = disegni(img);
  it('trova i due disegni sul foglio, da sinistra a destra', () => {
    expect(trovati).toHaveLength(2);
    trovati.forEach((q, i) => {
      const x = [100, 540][i];
      [[x, 520], [x + 240, 520], [x + 240, 120], [x, 120]].forEach(([a, b], k) => {
        expect(Math.abs(q[k][0] * img.w - a)).toBeLessThan(8);
        expect(Math.abs(q[k][1] * img.h - b)).toBeLessThan(8);
      });
    });
  });
  it('legge un muro ogni due linee e la porta segnata con la croce', () => {
    const piano = leggiPianta(raddrizza(img, trovati[1], 6, 10, 0.35, 100), 6, 10, 0.35);
    const { vani } = new Mappa(piano);
    expect(vani).toHaveLength(2);
    const aree = vani.map((v) => v.area).sort((a, b) => a - b);
    // spazio libero fra i bordi interni delle linee: 5,32 × 4,12 e 5,32 × 4,92 m
    expect(Math.abs(aree[0] - 21.9)).toBeLessThan(0.5);
    expect(Math.abs(aree[1] - 26.2)).toBeLessThan(0.5);
    expect(piano.aperture.map((a) => a.tipo)).toEqual(['porta']);
  });
});
