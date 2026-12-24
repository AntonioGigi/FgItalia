import { describe, expect, it } from 'vitest';
import { calcolaFinanziamento, coefficienteDaTabella, pulisciFinanziamenti, pulisciTabelle, TABELLE_VUOTE, type CalcoloFinanziamento, type Finanziamento } from '../src/lib/finanziamenti';

const base = { imponibileCent: 1_000_000, totaleCent: 1_220_000 };
const f = (extra: Partial<Finanziamento> = {}): Finanziamento => ({
  tipo: 'leasing', tabella: '', mesi: 48, coefficiente: 2.5, importo: null, descrizione: '', anticipo: 0, riscatto: 0, speseIniziali: 0, speseRata: 0, pianoInPdf: false, ...extra,
});
const calcola = (extra: Partial<Finanziamento> = {}) => {
  const c = calcolaFinanziamento(f(extra), base);
  if ('errore' in c) throw new Error(c.errore);
  return c;
};
const somma = (c: CalcoloFinanziamento, k: 'capitaleCent' | 'interessiCent') => c.piano.reduce((s, r) => s + r[k]!, 0);

describe('piano di ammortamento', () => {
  it('ritrova il tasso di un finanziamento noto (10.000 €, 12 mesi, 12% annuo: rata 888,49)', () => {
    const c = calcola({ mesi: 12, coefficiente: 8.8849 });
    expect(c.rataCent).toBe(88_849);
    expect(c.tan).toBeCloseTo(12, 1);
    expect(c.piano[0]).toMatchObject({ interessiCent: 10_000, capitaleCent: 78_849, residuoCent: 921_151 });
    expect(c.piano.at(-1)!.residuoCent).toBe(0);
  });

  it('i conti tornano al centesimo con anticipo e riscatto', () => {
    const c = calcola({ anticipo: 10, riscatto: 1, coefficiente: 2.4137, mesi: 60 });
    expect(c).toMatchObject({ anticipoCent: 100_000, finanziatoCent: 900_000, riscattoCent: 10_000, rataCent: 21_723 });
    expect(somma(c, 'capitaleCent')).toBe(900_000 - 10_000);
    expect(somma(c, 'interessiCent')).toBe(c.interessiCent);
    expect(c.piano).toHaveLength(60);
    expect(c.piano.at(-1)!.residuoCent).toBe(10_000);
    expect(c.totaleCent).toBe(100_000 + 21_723 * 60 + 10_000);
    // il debito scende sempre e gli interessi pure
    c.piano.slice(1).forEach((r, k) => {
      expect(r.residuoCent).toBeLessThan(c.piano[k].residuoCent);
      expect(r.interessiCent!).toBeLessThanOrEqual(c.piano[k].interessiCent! + 1);
    });
  });

  it('a tasso zero gli interessi sono zero', () => {
    const c = calcola({ mesi: 20, coefficiente: 5 });
    expect(c.tan).toBe(0);
    expect(c.interessiCent).toBe(0);
    expect(c.piano.every((r) => r.interessiCent === 0)).toBe(true);
  });

  it('il prestito parte dal totale con IVA e il TAEG comprende le spese', () => {
    const senza = calcola({ tipo: 'prestito', mesi: 12, coefficiente: 8.8849 });
    expect(senza.importoCent).toBe(1_220_000);
    expect(senza.taeg).toBeCloseTo(12.68, 1); // (1 + 1%)^12 - 1
    const con = calcola({ tipo: 'prestito', mesi: 12, coefficiente: 8.8849, speseIniziali: 150, speseRata: 2 });
    expect(con.tan).toBe(senza.tan);
    expect(con.taeg!).toBeGreaterThan(senza.taeg!);
    expect(con.totaleCent).toBe(senza.totaleCent + 15_000 + 2_400);
  });

  it('il noleggio elenca i canoni, senza capitale né interessi', () => {
    const c = calcola({ tipo: 'noleggio', mesi: 36, coefficiente: 3.1, riscatto: 5 });
    expect(c.riscattoCent).toBe(0);
    expect(c.tan).toBeUndefined();
    expect(c.piano[0]).toEqual({ numero: 1, rataCent: 31_000, residuoCent: 31_000 * 35, pagatoCent: 31_000 });
    expect(c.piano.at(-1)!.residuoCent).toBe(0);
  });

  it('usa un importo scritto a mano e segnala i coefficienti impossibili', () => {
    expect(calcola({ importo: 2500.5 }).importoCent).toBe(250_050);
    expect(calcolaFinanziamento(f({ coefficiente: 0.025 }), base)).toEqual({ errore: expect.stringContaining('troppo basso') });
    expect(calcola({ coefficiente: 25 }).avviso).toContain('Controlla il coefficiente');
    expect(calcola({ tipo: 'noleggio', coefficiente: 0.025 }).avviso).toContain('Controlla il coefficiente');
    for (const sbagliato of [{ mesi: NaN }, { mesi: 0 }, { mesi: 500 }, { coefficiente: NaN }, { importo: NaN }, { importo: 0 }, { anticipo: 100 }, { anticipo: NaN }, { speseRata: -1 }])
      expect(calcolaFinanziamento(f(sbagliato), base)).toHaveProperty('errore');
  });
});

describe('tabelle dei coefficienti', () => {
  const tabella = { ...TABELLE_VUOTE[0], righe: [{ mesi: 48, finoA: null, coefficiente: 2.4 }, { mesi: 48, finoA: 5000, coefficiente: 2.7 }, { mesi: 48, finoA: 15000, coefficiente: 2.5 }, { mesi: 60, finoA: 5000, coefficiente: 2.2 }] };
  it('sceglie lo scaglione giusto', () => {
    expect([5000, 5000.01, 15000, 90000].map((e) => coefficienteDaTabella(tabella, 48, e))).toEqual([2.7, 2.5, 2.5, 2.4]);
    expect(coefficienteDaTabella(tabella, 60, 9000)).toBeNull();
    expect(coefficienteDaTabella(TABELLE_VUOTE[0], 48, 1000)).toBeNull();
  });
  it('ripulisce e controlla quello che arriva dal pannello', () => {
    const ok = pulisciTabelle([{ ...tabella, id: 'x' }, { ...tabella, id: 'x', tipo: 'prestito', riscatto: 3 }]);
    expect(ok).toHaveLength(2);
    expect((ok as (typeof tabella)[]).map((t) => [t.id, t.riscatto])).toEqual([['x', 1], ['x-2', 0]]);
    expect((ok as (typeof tabella)[])[0].righe[0].finoA).toBe(5000);
    expect(pulisciTabelle([{ ...tabella, nome: '' }])).toContain('nome');
    expect(pulisciTabelle([{ ...tabella, righe: [{ mesi: 48, coefficiente: 2 }, { mesi: 48, coefficiente: 3 }] }])).toContain('due volte');
    expect(pulisciTabelle([{ ...tabella, righe: [{ mesi: 48, coefficiente: -2 }] }])).toContain('coefficiente');
    expect(pulisciFinanziamenti([{ tipo: 'mutuo' }, null, { ...f(), tipo: 'prestito', riscatto: 9 }])).toEqual([f({ tipo: 'prestito' })]);
  });
});
