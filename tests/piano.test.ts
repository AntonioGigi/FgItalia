import { describe, expect, it } from 'vitest';
import { aggiungiStanza, ingrandisci, leggiPiano, Mappa, metti, pianoDaStanza, spostaMuro, type Piano } from '../src/lib/piano';
import { angoliProposti, leggiPianta, raddrizza, type Grigi, type Quattro } from '../src/lib/leggi-pianta';
import { ARREDI, MODELLI, siToccano, STANZA } from '../src/lib/studio';

/** Foglio bianco su cui disegnare in metri, con mezzo metro di margine */
function foglio(l: number, p: number, k = 90, fondo = 245) {
  const m = 0.5;
  const [w, h] = [Math.round((l + 2 * m) * k), Math.round((p + 2 * m) * k)];
  const px = new Uint8Array(w * h).fill(fondo);
  const rett = (x0: number, y0: number, x1: number, y1: number, v = 20) => {
    for (let y = Math.round((y0 + m) * k); y < Math.round((y1 + m) * k); y++) for (let x = Math.round((x0 + m) * k); x < Math.round((x1 + m) * k); x++) px[y * w + x] = v;
  };
  return { img: { px, w, h } as Grigi, rett, m };
}
const arco = (img: Grigi, cx: number, cy: number, r: number, m: number, k = 90) => {
  for (let t = 0; t < 1; t += 0.002) img.px[Math.round((cy + m + r * Math.sin((t * Math.PI) / 2)) * k) * img.w + Math.round((cx + m + r * Math.cos((t * Math.PI) / 2)) * k)] = 30;
};

/** 10 × 7 m: due stanze sopra, corridoio e palestra sotto; porte da 90, una finestra */
function studioPieno() {
  const f = foglio(10, 7);
  const { rett } = f;
  rett(0, 0, 10, 0.3); rett(0, 6.7, 10, 7); rett(0, 0, 0.3, 7); rett(9.7, 0, 10, 7);
  rett(2, 0, 3.5, 0.3, 245); rett(2, 0.02, 3.5, 0.06); rett(2, 0.13, 3.5, 0.17); rett(2, 0.24, 3.5, 0.28); // finestra
  rett(0.3, 3, 9.7, 3.1); rett(1, 3, 1.9, 3.1, 245); rett(7, 3, 7.9, 3.1, 245); // tramezzo con due porte
  rett(5, 0.3, 5.1, 3);
  arco(f.img, 1, 3.1, 0.9, f.m);
  rett(1, 1, 1.9, 1.03); rett(1, 1.97, 1.9, 2); rett(1, 1, 1.03, 2); // un lettino disegnato
  return f;
}

describe('lettura della piantina', () => {
  it('muri pieni: trova stanze, porte e finestra e non scambia i mobili per muri', () => {
    const { img, m } = studioPieno();
    const piano = leggiPianta(img, 10, 7, m);
    const vani = new Mappa(piano).vani.sort((a, b) => b.area - a.area);
    expect(vani).toHaveLength(3);
    expect(vani[0].area).toBeCloseTo(9.4 * 3.6, -0.5);
    expect(vani[0].l).toBeCloseTo(9.4, 0);
    expect(piano.aperture.filter((a) => a.tipo === 'porta')).toHaveLength(2);
    expect(piano.aperture.filter((a) => a.tipo === 'finestra')).toHaveLength(1);
    for (const a of piano.aperture.filter((x) => x.tipo === 'porta')) expect(a.l).toBeCloseTo(0.9, 1);
  });

  it('muri a doppia linea', () => {
    const { img, rett, m } = foglio(8, 5);
    const linea = 0.03;
    const orizz = (y: number, x0: number, x1: number) => rett(x0, y, x1, y + linea);
    const vert = (x: number, y0: number, y1: number) => rett(x, y0, x + linea, y1);
    orizz(0, 0, 8); orizz(4.97, 0, 8); vert(0, 0, 5); vert(7.97, 0, 5);
    orizz(0.25, 0.25, 4); orizz(0.25, 4.12, 7.75); orizz(4.72, 0.25, 4); orizz(4.72, 4.12, 7.75); vert(0.25, 0.25, 4.75); vert(7.72, 0.25, 4.75);
    vert(4, 0.25, 3); vert(4.1, 0.25, 3); vert(4, 3.9, 4.75); vert(4.1, 3.9, 4.75);
    const piano = leggiPianta(img, 8, 5, m);
    const vani = new Mappa(piano).vani;
    expect(vani).toHaveLength(2);
    expect(piano.aperture).toHaveLength(1);
    expect(piano.aperture[0].tipo).toBe('porta');
    expect(vani[0].l + vani[1].l).toBeCloseTo(7.38, 0);
  });

  it('foto storta e con un’ombra: con i quattro angoli torna dritta', () => {
    const { img } = studioPieno();
    const [w, h] = [900, 700];
    const storta: Grigi = { px: new Uint8Array(w * h).fill(200), w, h };
    const veri: Quattro = [[0.12, 0.86], [0.9, 0.82], [0.84, 0.14], [0.16, 0.1]];
    const m = 0.5;
    // ogni pixel della foto cerca il suo punto sul disegno: è la trasformazione inversa di raddrizza
    const [l, p] = [10, 7];
    const lato = (v: number, a: number, b: number) => a + (b - a) * v;
    for (let i = 0; i <= 2400; i++) for (let j = 0; j <= 1800; j++) {
      const [u, v] = [i / 2400, j / 1800];
      const x = lato(v, lato(u, veri[3][0], veri[2][0]), lato(u, veri[0][0], veri[1][0]));
      const y = lato(v, lato(u, veri[3][1], veri[2][1]), lato(u, veri[0][1], veri[1][1]));
      const c = img.px[Math.min(img.h - 1, Math.round((v * p + m) * 90)) * img.w + Math.min(img.w - 1, Math.round((u * l + m) * 90))];
      storta.px[Math.floor(y * h) * w + Math.floor(x * w)] = c * (0.55 + 0.4 * x);
    }
    const trovati = angoliProposti(storta);
    trovati.forEach(([x, y], i) => {
      expect(Math.abs(x - veri[i][0])).toBeLessThan(0.02);
      expect(Math.abs(y - veri[i][1])).toBeLessThan(0.02);
    });
    const piano = leggiPianta(raddrizza(storta, trovati, l, p, 0.3, 80), l, p, 0.3);
    expect(new Mappa(piano).vani).toHaveLength(3);
  });

  it('un’immagine senza muri dà comunque una stanza da cui partire', () => {
    const { img, m } = foglio(6, 4);
    const vani = new Mappa(leggiPianta(img, 6, 4, m)).vani;
    expect(vani).toHaveLength(1);
    expect(vani[0].area).toBeGreaterThan(20);
  });
});

describe('studio con più stanze', () => {
  const uno = pianoDaStanza({ ...STANZA, l: 5, p: 4 });
  const { piano: due } = aggiungiStanza(uno, 'Palestra', 6, 5);

  it('aggiunge una stanza con la misura chiesta e ci si arriva dalla porta', () => {
    const m = new Mappa(due);
    expect(m.vani.map((v) => v.nome).sort()).toEqual(['Palestra', 'Sala trattamenti']);
    const palestra = m.vani.find((v) => v.nome === 'Palestra')!;
    expect(palestra.l).toBeCloseTo(6, 0);
    expect(palestra.area).toBeCloseTo(30, -0.5);
    expect(palestra.pavimento).toBe('blu');
    const sala = m.vani.find((v) => v.nome !== 'Palestra')!;
    const strada = m.percorso([sala.x, sala.z], [palestra.x, palestra.z]);
    expect(Math.hypot(strada.at(-1)![0] - palestra.x, strada.at(-1)![1] - palestra.z)).toBeLessThan(0.1);
    // la strada attraversa il muro in comune solo dove c'è la porta
    const chiuso: Piano = { ...due, aperture: due.aperture.filter((a) => a.tipo === 'finestra') };
    expect(new Mappa(chiuso).percorso([sala.x, sala.z], [palestra.x, palestra.z])).toEqual([]);
  });

  it('gli oggetti non entrano nei muri e ci scivolano lungo', () => {
    const m = new Mappa(uno);
    const o = { x: 0, z: 0, r: 0, l: 0.7, p: 2 };
    expect(m.ciSta(o)).toBe(true);
    expect(m.ciSta({ ...o, x: 2.4 })).toBe(false);
    const s = m.sistema({ ...o, x: 4, z: 0.4 }, [0, 0]);
    expect(s.x).toBeCloseTo(2.15, 1);
    expect(s.z).toBeCloseTo(0.4);
  });

  it('spostando un muro le stanze cambiano misura', () => {
    const destra = uno.muri.findIndex((m) => m.a[0] > 2 && m.b[0] > 2);
    const nuovo = spostaMuro(uno, destra, uno.muri[destra].b[1] > uno.muri[destra].a[1] ? -1 : 1);
    expect(new Mappa(nuovo).vani[0].area).toBeCloseTo(24, 0);
    expect(new Mappa(ingrandisci(uno, 2)).vani[0].area).toBeCloseTo(80, -1);
  });

  it('mette le porte solo dove c’è posto e rilegge quello che ha salvato', () => {
    expect(metti(uno, 0, 2, 'porta')!.aperture).toHaveLength(uno.aperture.length + 1);
    expect(metti(uno, 2, 2.5, 'porta')).toBeUndefined();
    expect(leggiPiano(JSON.parse(JSON.stringify(due)))).toEqual(due);
    expect(leggiPiano({ l: 5, p: 4, muri: [{ a: [0], b: null, s: 1 }], aperture: [], nomi: [] })).toBeUndefined();
    expect(leggiPiano(null)).toBeUndefined();
  });
});

describe('esempio con più stanze', () => {
  it('ha cinque stanze collegate e gli arredi al loro posto', () => {
    const { stanza, oggetti } = MODELLI.completo;
    const m = new Mappa(stanza.piano!);
    expect(m.vani.map((v) => v.nome).sort()).toEqual(['Bagno', 'Palestra', 'Reception', 'Sala 1', 'Sala 2']);
    for (const v of m.vani) expect(m.percorso([m.vani[0].x, m.vani[0].z], [v.x, v.z]).length, v.nome).toBeGreaterThan(v === m.vani[0] ? -1 : 0);
    const misure: Record<string, [number, number]> = { 'classic-reformer': [2.43, 0.84] };
    const con = oggetti.map((o) => {
      const a = ARREDI.find((x) => x.id === o.id);
      const [l, p] = misure[o.id] ?? [a?.l ?? 0.5, a?.p ?? 0.5];
      return { ...o, l, p };
    });
    for (const o of con) expect(m.ciSta(o), `${o.id} ${o.x} ${o.z}`).toBe(true);
    con.forEach((a, i) => con.slice(i + 1).forEach((b) => expect(siToccano(a, b), `${a.id} e ${b.id}`).toBe(false)));
  });
});
