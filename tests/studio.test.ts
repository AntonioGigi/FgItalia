import { describe, expect, it } from 'vitest';
import { ARREDI, dentro, formaPilates, leggiProgetto, misure, riepilogo, siToccano, STANZA, testoRichiesta, vistaDaFoto, type Elemento } from '../src/lib/studio';
import { righe, sceltaValida } from '../src/lib/confronto';

const elementi = new Map<string, Elemento>([...ARREDI, { id: 'back-4-tx', nome: 'BACK 4 TX', forma: 'carrello' as const, l: 0.5, p: 0.5, h: 1.3, gruppo: 'Tecarterapia' }].map((e) => [e.id, e]));

describe('progetta il tuo studio', () => {
  it('legge le misure del catalogo', () => {
    expect(misure('2430 × 840 × 390 mm')).toEqual({ lungo: 2.43, largo: 0.84, alto: 0.39 });
    expect(misure('31 × 28 × 16 cm')).toEqual({ lungo: 0.31, largo: 0.28, alto: 0.16 });
    expect(misure('su richiesta')).toBeUndefined();
    expect(formaPilates('EMA 2.1 con Half Tower', 1.98)).toBe('halftower');
    expect(formaPilates('EMW Cadillac Bed', 2)).toBe('cadillac');
    expect(formaPilates('EMA Flat Bed', 0.43)).toBe('reformer');
  });

  it('segnala gli oggetti che si toccano, anche ruotati', () => {
    const lettino = { x: 0, z: 0, r: 0, l: 0.7, p: 2 };
    expect(siToccano(lettino, { ...lettino, x: 0.8 })).toBe(false);
    expect(siToccano(lettino, { ...lettino, x: 0.8, r: 90 })).toBe(true);
    expect(siToccano(lettino, { ...lettino, x: 0.7 })).toBe(false);
    // i rettangoli dritti che li contengono si toccano, gli oggetti veri no
    expect(siToccano({ x: 0, z: 0, r: 45, l: 0.2, p: 2 }, { x: 0.6, z: -0.6, r: 45, l: 0.2, p: 0.2 })).toBe(false);
  });

  it('non fa uscire gli oggetti dalla stanza', () => {
    const o = dentro({ x: 9, z: -9, r: 90, l: 0.7, p: 2 }, { l: 5, p: 4 });
    expect(o.x).toBeCloseTo(1.5);
    expect(o.z).toBeCloseTo(-1.65);
  });

  it('prepara il testo del preventivo separando catalogo e arredi', () => {
    const oggetti = [{ id: 'lettino' }, { id: 'back-4-tx' }, { id: 'lettino' }, { id: 'sparito' }];
    expect(riepilogo(oggetti, elementi).prodotti).toHaveLength(1);
    const testo = testoRichiesta(STANZA, oggetti, elementi);
    expect(testo).toContain('5 × 4 m');
    expect(testo).toContain('- 1 × BACK 4 TX');
    expect(testo).toContain('- 2 × Lettino');
  });

  it('un salvataggio rovinato non blocca la pagina', () => {
    expect(leggiProgetto('{', elementi)).toBeUndefined();
    expect(leggiProgetto(null, elementi)).toBeUndefined();
    const p = leggiProgetto(JSON.stringify({ stanza: { l: 999, pavimento: 'oro' }, oggetti: [{ id: 'lettino', x: 1, z: 0, r: 0 }, { id: 'boh', x: 0, z: 0, r: 0 }, null] }), elementi)!;
    expect(p.stanza).toMatchObject({ l: 30, p: 4, pavimento: 'rovere' });
    expect(p.oggetti).toHaveLength(1);
  });

  // macchina finta in un punto noto: si proiettano gli angoli e si deve ritrovare lo stesso punto
  const scatta = (pos: number[], mira: number[], f: number, foto: { l: number; h: number }, l: number, p: number) => {
    const n = (v: number[]) => v.map((x) => x / Math.hypot(...v));
    const x = (a: number[], b: number[]) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dietro = n(pos.map((v, i) => v - mira[i]));
    const destra = n(x([0, 1, 0], dietro));
    const alto = x(dietro, destra);
    const s = (a: number[], b: number[]) => a.reduce((t, v, i) => t + v * b[i], 0);
    return [[-l / 2, p / 2], [l / 2, p / 2], [l / 2, -p / 2], [-l / 2, -p / 2]].map(([a, b]) => {
      const d = [a - pos[0], -pos[1], b - pos[2]];
      const z = -s(dietro, d);
      return [foto.l / 2 + (f * s(destra, d)) / z, foto.h / 2 - (f * s(alto, d)) / z] as [number, number];
    });
  };

  it.each([
    ['di lato', [2.5, 1.6, 4], [0, 0.3, 0]],
    ['di fronte', [0, 1.6, 4.5], [0, 0.4, 0]],
    ['da un angolo', [-3, 1.5, 3], [0.2, 0.5, -0.3]],
  ])('ritrova da dove è stata scattata la foto: %s', (_, pos, mira) => {
    const foto = { l: 1600, h: 1200 };
    const v = vistaDaFoto(scatta(pos, mira, 1200, foto, 3, 2.5), { l: 3, p: 2.5 }, foto)!;
    expect(v.f).toBeCloseTo(1200, 0);
    pos.forEach((x, i) => expect(v.posizione[i]).toBeCloseTo(x, 2));
  });

  it('rifiuta punti allineati o in ordine sbagliato', () => {
    const foto = { l: 1000, h: 800 };
    expect(vistaDaFoto([[0, 0], [1, 1], [2, 2], [3, 3]], { l: 3, p: 3 }, foto)).toBeUndefined();
    const giusti = scatta([1, 1.6, 4], [0, 0.3, 0], 800, foto, 3, 2.5);
    expect(vistaDaFoto([giusti[1], giusti[0], giusti[3], giusti[2]], { l: 3, p: 2.5 }, foto)).toBeUndefined();
  });
});

describe('confronto', () => {
  const s = [{ id: 'a', gruppo: 'Tecar' }, { id: 'b', gruppo: 'Tecar' }, { id: 'c', gruppo: 'Laser' }, { id: 'd', gruppo: 'Tecar' }, { id: 'e', gruppo: 'Tecar' }];
  it('tiene al massimo tre modelli dello stesso tipo', () => {
    expect(sceltaValida(['a', 'a', 'x', 'c', 'b', 'd', 'e'], s)).toEqual(['a', 'b', 'd']);
    expect(sceltaValida([''], s)).toEqual([]);
  });
  it('mette prima i dati che hanno tutti e segna le differenze', () => {
    const r = righe([
      { specifiche: [{ nome: 'Solo A', valore: '1' }, { nome: 'Peso', valore: '2 kg' }, { nome: 'Canali', valore: '4' }] },
      { specifiche: [{ nome: 'Peso', valore: '3 kg' }, { nome: 'Canali', valore: '4' }] },
    ]);
    expect(r.map((x) => [x.nome, x.diversi])).toEqual([['Peso', true], ['Canali', false], ['Solo A', true]]);
  });
});
