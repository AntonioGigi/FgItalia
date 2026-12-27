import { getStore } from './archivio';
import { randomBytes } from 'node:crypto';

export const STATI = {
  in_attesa_pagamento: 'In attesa di pagamento',
  ricevuto: 'Ricevuto',
  in_lavorazione: 'In lavorazione',
  spedito: 'Spedito',
  consegnato: 'Consegnato',
  annullato: 'Annullato',
} as const;

export type StatoOrdine = keyof typeof STATI;

export interface Indirizzo {
  nome?: string;
  via?: string;
  via2?: string;
  cap?: string;
  citta?: string;
  provincia?: string;
  paese?: string;
}

export interface Ordine {
  numero: string;
  /** codice segreto nel link inviato al cliente per vedere lo stato dell'ordine */
  token: string;
  creato: string;
  stato: StatoOrdine;
  pagato: boolean;
  cliente: { nome: string; email: string; telefono?: string };
  spedizione: Indirizzo;
  fatturazione: Indirizzo & { partitaIva?: string; codiceSdiPec?: string; codiceFiscale?: string };
  righe: { id?: string; titolo: string; quantita: number; unitarioCent: number; totaleCent: number }[];
  totali: { prodottiCent: number; spedizioneCent: number; totaleCent: number };
  consegna?: { corriere?: string; tracking?: string; link?: string };
  storico: { stato: StatoOrdine; data: string; nota?: string }[];
  stripe: { sessione: string; pagamento?: string };
  /** id dell'account del cliente, se era collegato al momento dell'acquisto */
  account?: string;
  /** fattura in PDF caricata dal pannello ordini (il file è nell'archivio "fatture") */
  fattura?: { nome: string; caricata: string };
  /** recesso inviato dal cliente con il pulsante nella pagina dell'ordine */
  recesso?: Recesso;
}

export interface Recesso {
  /** data e ora di invio (ISO) */
  data: string;
  nome: string;
  prodotti: { titolo: string; quantita: number }[];
  nota?: string;
  /** false se l'email di ricevuta al cliente non è partita */
  ricevuta?: boolean;
}

export const archivioOrdini = () => getStore({ name: 'ordini', consistency: 'strong' });
export const archivioFatture = () => getStore({ name: 'fatture', consistency: 'strong' });

/** Es. FG-261026-7KQ3: data + 4 caratteri casuali (senza lettere ambigue) */
export function nuovoNumeroOrdine(data = new Date()): string {
  const alfabeto = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const casuale = [...randomBytes(4)].map((b) => alfabeto[b % alfabeto.length]).join('');
  const aammgg = data.toISOString().slice(2, 10).replace(/-/g, '');
  return `FG-${aammgg}-${casuale}`;
}

export const nuovoToken = () => randomBytes(18).toString('base64url');

export const numeroValido = (n: unknown): n is string => typeof n === 'string' && /^FG-\d{6}-[A-Z0-9]{4}$/.test(n);

export async function leggiOrdine(numero: string): Promise<Ordine | null> {
  if (!numeroValido(numero)) return null;
  return (await archivioOrdini().get(numero, { type: 'json' })) as Ordine | null;
}

export const salvaOrdine = (ordine: Ordine) => archivioOrdini().setJSON(ordine.numero, ordine);

export async function elencoOrdini(): Promise<Ordine[]> {
  const archivio = archivioOrdini();
  const { blobs } = await archivio.list();
  const ordini = await Promise.all(blobs.map((b) => archivio.get(b.key, { type: 'json' }) as Promise<Ordine | null>));
  return ordini.filter((o): o is Ordine => !!o).sort((a, b) => b.creato.localeCompare(a.creato));
}

const GIORNO = 86_400_000;
/** termine di legge per recedere, dalla consegna */
export const GIORNI_RECESSO = 14;
/**
 * Il pulsante resta attivo qualche giorno in più: se il 14º giorno è festivo il termine si sposta, e la data
 * "consegnato" la segna FGItalia a mano. Se il recesso è arrivato in tempo lo valuta FGItalia.
 */
const TOLLERANZA_RECESSO = 4;

/**
 * Il recesso online vale per gli acquisti dei consumatori: ordine pagato, non annullato, senza partita IVA,
 * fino a 14 giorni dalla consegna (prima della consegna si può sempre).
 */
export function recedibile(o: Ordine, adesso = Date.now()): boolean {
  if (!o.pagato || o.stato === 'annullato' || o.recesso || o.fatturazione.partitaIva) return false;
  // conta l'ultima volta che è stato segnato consegnato (le correzioni dal pannello valgono a favore del cliente)
  const consegna = o.stato === 'consegnato' ? o.storico.findLast((s) => s.stato === 'consegnato') : undefined;
  return !consegna || adesso < Date.parse(consegna.data) + (GIORNI_RECESSO + TOLLERANZA_RECESSO) * GIORNO;
}

/** Quello che il cliente può vedere del proprio ordine */
export function vistaCliente(o: Ordine) {
  return {
    numero: o.numero,
    creato: o.creato,
    stato: o.stato,
    statoTesto: STATI[o.stato],
    pagato: o.pagato,
    righe: o.righe,
    totali: o.totali,
    consegna: o.consegna,
    storico: o.storico,
    spedizione: { citta: o.spedizione.citta, provincia: o.spedizione.provincia },
    fattura: !!o.fattura,
    recedibile: recedibile(o),
    recesso: o.recesso,
  };
}
