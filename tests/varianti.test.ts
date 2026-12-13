import { describe, expect, it, vi } from 'vitest';
import { idBase, idVariante, paginaProdotto, slugVariante, titoloVariante } from '../src/lib/varianti';
import { calcolaTotali, normalizzaCarrello, type Catalogo } from '../src/lib/negozio';
import type { Sconto } from '../src/lib/promozioni';

vi.mock('astro:content', () => ({ getCollection: async () => [] }));
const { scontoSu } = await import('../src/lib/promozioni');

describe('varianti di prodotto', () => {
  it('crea un id stabile per ogni variante e risale alla scheda', () => {
    expect(slugVariante('Rovere naturale')).toBe('rovere-naturale');
    expect(slugVariante('Àcero')).toBe('acero');
    const id = idVariante('emw-2-0-core', 'Acero');
    expect(id).toBe('emw-2-0-core~acero');
    expect(idBase(id)).toBe('emw-2-0-core');
    expect(idBase('emw-2-0-core')).toBe('emw-2-0-core');
    expect(paginaProdotto(id)).toBe('/prodotti/emw-2-0-core/');
    expect(titoloVariante('EMW 2.0 Core', 'Acero')).toBe('EMW 2.0 Core – Acero');
  });

  it('applica la stessa percentuale di sconto al prezzo della variante', () => {
    const sconto = { percentuale: 10, listino: 935.89, prezzo: 842.3 } as Sconto;
    expect(scontoSu(sconto, 1191.26)).toMatchObject({ percentuale: 10, listino: 1191.26, prezzo: 1072.13 });
    expect(scontoSu(undefined, 1191.26)).toBeUndefined();
  });

  it('nel carrello si paga il prezzo della variante scelta, il prodotto generico non è acquistabile', () => {
    const catalogo: Catalogo = {
      negozioAttivo: true,
      spedizione: { costo: 0, gratisDa: 0 },
      prodotti: {
        'emw-2-0-core': { titolo: 'EMW 2.0 Core', disponibilita: 'disponibile' },
        'emw-2-0-core~acero': { titolo: 'EMW 2.0 Core – Acero', prezzo: 1191.26, disponibilita: 'disponibile' },
        'emw-2-0-core~rovere': { titolo: 'EMW 2.0 Core – Rovere', prezzo: 935.89, disponibilita: 'disponibile' },
      },
    };
    const righe = normalizzaCarrello(
      [
        { id: 'emw-2-0-core', quantita: 1 },
        { id: 'emw-2-0-core~acero', quantita: 1 },
        { id: 'emw-2-0-core~rovere', quantita: 2 },
      ],
      catalogo,
    );
    expect(righe.map((r) => r.id)).toEqual(['emw-2-0-core~acero', 'emw-2-0-core~rovere']);
    const totali = calcolaTotali(righe, catalogo);
    expect(totali.imponibileCent).toBe(119126 + 2 * 93589);
  });
});
