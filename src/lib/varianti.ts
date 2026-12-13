/**
 * Varianti di un prodotto (es. finitura Acero / Rovere) con un prezzo proprio.
 * Nel carrello e negli ordini ogni variante ha un id "prodotto~variante", così il
 * prezzo pagato resta quello pubblicato per quella precisa variante.
 */

export const SEPARATORE_VARIANTE = '~';

export const slugVariante = (nome: string) =>
  nome
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

export const idVariante = (idProdotto: string, nome: string) => `${idProdotto}${SEPARATORE_VARIANTE}${slugVariante(nome)}`;

/** Id della scheda prodotto, togliendo l'eventuale variante */
export const idBase = (id: string) => id.split(SEPARATORE_VARIANTE)[0];

/** Indirizzo della scheda prodotto anche per una riga di carrello o d'ordine con variante */
export const paginaProdotto = (id: string) => `/prodotti/${encodeURIComponent(idBase(id))}/`;

export const titoloVariante = (titolo: string, nome: string) => `${titolo} – ${nome}`;
