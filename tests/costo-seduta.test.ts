import { expect, it } from 'vitest';
import { costoSeduta, durata } from '../src/lib/costo-seduta';

it('divide il prezzo per le sedute e dice in quanto si ripaga', () => {
  const r = costoSeduta({ prezzo: 4600, sedute: 10, anni: 5, inPiu: 10 })!;
  expect(r.totali).toBe(2300);
  expect(r.aSeduta).toBeCloseTo(2);
  expect(r.mesi).toBe(12);
  expect(costoSeduta({ prezzo: 4600, sedute: 10, anni: 5 })!.mesi).toBeUndefined();
});
it('non inventa un risultato se manca un dato', () => {
  for (const c of [{ prezzo: 0, sedute: 10, anni: 5 }, { prezzo: 100, sedute: NaN, anni: 5 }, { prezzo: 100, sedute: -1, anni: 5 }]) expect(costoSeduta(c)).toBeUndefined();
});
it('scrive la durata in parole', () => {
  expect([1, 8, 12, 13, 26].map(durata)).toEqual(['1 mese', '8 mesi', '1 anno', '1 anno e 1 mese', '2 anni e 2 mesi']);
});
