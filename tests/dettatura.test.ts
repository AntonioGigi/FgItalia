import { describe, expect, it } from 'vitest';
import { interpretaDettatura, numeroAParole, type ProdottoDettabile } from '../src/lib/dettatura';

const prodotti: ProdottoDettabile[] = (
  [
    ['GENESY 600', 490.98], ['GENESY 1500', 720.49], ['GENESY 3000', 876], ['MEDISOUND 3000', 900], ['Magnetomed 7200', 1390], ['Duo Tens', null],
    ['BACK 3 TX', null], ['BACK 4 TX', null], ['PHYSIOLASER 6.0', null], ['PHYSIOLASER 6.0 PRO', null], ['Wunda Chair in rovere', 800], ['Crema conduttrice Arnica Montana 10%', 12],
    ['DIACARE 5000', null, 'Tecarterapia'], ['Crema Massaggio', 9],
  ] as [string, number | null, string?][]
).map(([titolo, prezzo, tipo]) => ({ id: titolo.toLowerCase().replace(/\W+/g, '-'), titolo, prezzo, codice: null, tipo }));
const clienti = [{ nome: 'Anna Verdi', email: 'anna@example.com', fatturazione: { ragioneSociale: 'Fisio Etna Srl' } }];
const leggi = (f: string) => interpretaDettatura(f, prodotti, clienti);
const righe = (f: string) => leggi(f).voci.map((v) => [v.quantita, v.trovati[0]?.titolo ?? `libera: ${v.detto}`, v.prezzo, v.sconto]);

describe('preventivo dettato a voce', () => {
  it('numeri a parole', () => {
    const casi = { uno: 1, ventuno: 21, ventotto: 28, quarantacinque: 45, cento: 100, duecentocinquanta: 250, mille: 1000, millecinquecento: 1500, duemilatrecento: 2300, dodicimila: 12000, tecar: null, centro: null, milano: null };
    for (const [p, n] of Object.entries(casi)) expect(numeroAParole(p), p).toBe(n);
  });

  it('una frase completa senza punteggiatura, come arriva dal microfono', () => {
    const f = 'preventivo per il dottor Mario Rossi due genesy 600 e una genesy 3000 a millecinquecento euro con sconto del 10% spedizione 50 euro valido 15 giorni nota pagamento a 30 giorni';
    expect(righe(f)).toEqual([[2, 'GENESY 600', undefined, undefined], [1, 'GENESY 3000', 1500, 10]]);
    expect(leggi(f)).toMatchObject({ nome: 'Dottor Mario Rossi', spedizione: 50, validitaGiorni: 15, note: 'Pagamento a 30 giorni' });
  });

  it('i numeri nei nomi dei prodotti non sono quantità', () => {
    expect(righe('due back 3 e una back 4 sconto 8% poi due physiolaser 6 punto 0 pro')).toEqual([
      [2, 'BACK 3 TX', undefined, undefined],
      [1, 'BACK 4 TX', undefined, 8],
      [2, 'PHYSIOLASER 6.0 PRO', undefined, undefined],
    ]);
  });

  it('importi con migliaia e centesimi, spedizione gratuita, mesi', () => {
    const f = "una magneto a €1.200 l'uno e un lettino su misura a 890 euro e 50 centesimi spedizione gratuita validità due mesi";
    expect(righe(f)).toEqual([[1, 'Magnetomed 7200', 1200, undefined], [1, 'libera: Lettino su misura', 890.5, undefined]]);
    expect(leggi(f)).toMatchObject({ spedizione: 0, validitaGiorni: 60 });
  });

  it('plurali, nomi inglesi detti in italiano e tipo di apparecchio', () => {
    expect(righe('sei creme conduttrici, due sedie wunda, una tecar').map((r) => r.slice(0, 2))).toEqual([
      [6, 'Crema conduttrice Arnica Montana 10%'],
      [2, 'Wunda Chair in rovere'],
      [1, 'DIACARE 5000'],
    ]);
  });

  it('sconto su tutto, senza toccare quello già detto per una riga', () => {
    expect(righe('un duo tens sconto 20%, una genesy 600, sconto totale del 5 per cento').map((r) => r[3])).toEqual([20, 5]);
  });

  it('riconosce il cliente registrato, l’azienda, l’email e il telefono', () => {
    expect(leggi('preventivo per Fisio Etna, un duo tens').registrato?.email).toBe('anna@example.com');
    expect(leggi('preventivo per studio Salus di Luca Neri, un duo tens')).toMatchObject({ ragioneSociale: 'Studio Salus', nome: 'Luca Neri' });
    expect(leggi('cliente Gino Blu email gino.blu chiocciola gmail punto com telefono 333 1234567 un duo tens')).toMatchObject({ nome: 'Gino Blu', email: 'gino.blu@gmail.com', telefono: '3331234567' });
  });

  it('frasi vuote o senza senso non inventano nulla', () => {
    expect(leggi('')).toEqual({ voci: [] });
    expect(leggi('buongiorno').voci.every((v) => !v.trovati.length)).toBe(true);
  });
});
