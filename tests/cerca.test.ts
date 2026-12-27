import { describe, expect, it } from 'vitest';
import { cercaTesti, normale } from '../src/lib/cerca';

const catalogo = {
  lettino: 'Lettino in legno pieghevole attrezzature',
  crema: 'Crema conduttrice Arnica PhysioFor per tecarterapia',
  elettrodi: 'Elettrodi adesivi 50x50 materiali di consumo',
  tape: 'Kinesio Taping blu nastro elastico',
  magneto: 'Magnum 3500 Pro magnetoterapia Globus',
  tecar: 'Diacare 5000 tecarterapia Globus',
  laser: 'Physiolaser 12.0 laserterapia',
};
const chiavi = Object.keys(catalogo);
const testi = Object.values(catalogo).map(normale);
const cerca = (q: string) => chiavi.filter((_, i) => cercaTesti(testi, q).trovati[i]);

describe('ricerca nel catalogo', () => {
  it('parole giuste: risultati esatti, senza aggiungerne di simili', () => {
    expect(cerca('Globus')).toEqual(['magneto', 'tecar']);
    expect(cercaTesti(testi, 'globus').simili).toBe(false);
    expect(cerca('globus tecar')).toEqual(['tecar']);
  });
  it.each([
    ['lettini', 'lettino'],
    ['elettrodo', 'elettrodi'],
    ['cerotti', 'tape'],
    ['magnete', 'magneto'],
    ['una crema per la tecar', 'crema'],
    ['eletrodi', 'elettrodi'],
    ['magnetotreapia', 'magneto'],
    ['phisiolaser', 'laser'],
  ])('“%s” trova %s', (q, atteso) => expect(cerca(q)).toContain(atteso));
  it('“tekar” trova le tecar e avvisa che sono risultati simili', () => {
    expect(cerca('tekar')).toContain('tecar');
    expect(cercaTesti(testi, 'tekar').simili).toBe(true);
  });
  it('se nessun prodotto ha tutte le parole mostra quelli che ne hanno una', () => {
    expect(cerca('laser schiena')).toEqual(['laser']);
    expect(cercaTesti(testi, 'laser schiena').simili).toBe(true);
  });
  it('non inventa risultati per parole senza senso o codici sbagliati', () => {
    expect(cerca('frigorifero')).toEqual([]);
    expect(cerca('9999')).toEqual([]);
  });
});
