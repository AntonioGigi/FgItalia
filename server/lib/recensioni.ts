import { getStore } from './archivio';
import { idBase } from '../../src/lib/varianti';
import type { Ordine } from './ordini';

/**
 * Recensioni dei prodotti: può scriverle solo chi ha un ordine consegnato (una per prodotto e per ordine).
 * Escono sul sito dopo il controllo dal pannello. Il Codice del consumo vieta di nascondere quelle negative:
 * si possono rifiutare solo per i motivi qui sotto, gli stessi spiegati ai visitatori nella scheda prodotto.
 */
export const MOTIVI_RIFIUTO = {
  offensiva: 'Contiene insulti o contenuti illeciti',
  dati: 'Contiene dati personali o sanitari',
  promesse: 'Promette effetti curativi o guarigioni',
  estranea: 'Non parla del prodotto acquistato',
} as const;
export type MotivoRifiuto = keyof typeof MOTIVI_RIFIUTO;

export interface Recensione {
  /** "<prodotto>__<numero ordine>": una sola recensione per prodotto acquistato */
  id: string;
  prodotto: string;
  titolo: string;
  ordine: string;
  /** come vuole comparire, es. "Maria R." */
  nome: string;
  voto: number;
  testo: string;
  creata: string;
  stato: 'in_attesa' | 'pubblicata' | 'rifiutata';
  motivo?: MotivoRifiuto;
  risposta?: { testo: string; data: string };
}

export const archivioRecensioni = () => getStore({ name: 'recensioni', consistency: 'strong' });

const PRODOTTO = /^[a-z0-9-]{1,120}$/;
export const prodottoValido = (id: unknown): id is string => typeof id === 'string' && PRODOTTO.test(id);
export const idRecensione = (prodotto: string, ordine: string) => `${prodotto}__${ordine}`;
export const idRecensioneValido = (id: unknown): id is string => typeof id === 'string' && /^[a-z0-9-]{1,120}__FG-\d{6}-[A-Z0-9]{4}$/.test(id);

export const leggiRecensione = async (id: unknown) =>
  idRecensioneValido(id) ? ((await archivioRecensioni().get(id, { type: 'json' })) as Recensione | null) : null;

/** Tutte, o solo quelle di un prodotto, dalla più recente */
export async function elencoRecensioni(prodotto?: string): Promise<Recensione[]> {
  const archivio = archivioRecensioni();
  const chiavi = (await archivio.list()).blobs.map((b) => b.key).filter((k) => idRecensioneValido(k) && (!prodotto || k.startsWith(`${prodotto}__`)));
  const tutte = await Promise.all(chiavi.map((k) => archivio.get(k, { type: 'json' }) as Promise<Recensione | null>));
  return tutte.filter((r): r is Recensione => !!r).sort((a, b) => b.creata.localeCompare(a.creata));
}

/** Quello che vedono i visitatori: mai il numero d'ordine */
export const vistaPubblica = (r: Recensione) => ({
  nome: r.nome,
  voto: r.voto,
  testo: r.testo,
  // solo il giorno: basta a chi legge
  data: r.creata.slice(0, 10),
  ...(r.risposta && { risposta: r.risposta.testo }),
});

/** Prodotti dell'ordine da recensire (le varianti contano come un prodotto solo), con la recensione se c'è già */
export async function recensibili(o: Ordine) {
  if (!o.pagato || o.stato !== 'consegnato') return [];
  const prodotti = new Map<string, string>();
  for (const r of o.righe) {
    const id = r.id ? idBase(r.id) : '';
    if (prodottoValido(id) && !prodotti.has(id)) prodotti.set(id, r.titolo);
  }
  return Promise.all(
    [...prodotti].map(async ([id, titolo]) => {
      const r = await leggiRecensione(idRecensione(id, o.numero));
      return { id, titolo, ...(r && { recensione: { voto: r.voto, testo: r.testo, stato: r.stato, ...(r.motivo && { motivo: MOTIVI_RIFIUTO[r.motivo] }) } }) };
    }),
  );
}
