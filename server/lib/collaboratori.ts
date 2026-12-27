import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { getStore } from './archivio';
import { variabile } from './ambiente';
import type { DueFattori } from './dueFattori';
import { TABELLE_VUOTE, type TabellaCoefficienti } from '../../src/lib/finanziamenti';
import type { Preventivo } from './pratiche';

/**
 * Collaboratori del pannello: account personali (email, password e verifica in due passaggi
 * obbligatoria) con meno permessi del titolare. Il titolare entra con ADMIN_PASSWORD come sempre.
 * Ogni azione che cambia qualcosa finisce nel registro attività, visibile solo al titolare.
 */

export interface Collaboratore {
  id: string;
  nome: string;
  email: string;
  attivo: boolean;
  creato: string;
  passwordHash?: string;
  dueFattori?: DueFattori;
  /** sale a ogni cambio di password, disattivazione o nuovo invito: le sessioni aperte decadono */
  versione: number;
  /** invito in corso: impronta del codice nel link e scadenza */
  invito?: { impronta: string; scadenza: number };
  ultimoAccesso?: string;
  /** compare nel PDF dei suoi preventivi come recapito del referente */
  telefono?: string;
  /** sconto massimo personale; se manca vale quello generale */
  scontoMassimo?: number;
  /** impronte dei dispositivi da cui è già entrato (per avvisare il titolare di quelli nuovi) */
  dispositivi?: string[];
  riattivato?: string;
  /** sospeso in automatico dopo troppi giorni senza accessi */
  inattivo?: boolean;
}

/** Chi sta usando il pannello */
export type Utente = { ruolo: 'admin'; id: 'admin'; nome: string } | { ruolo: 'collaboratore'; id: string; nome: string; email: string };

export const TITOLARE: Utente = { ruolo: 'admin', id: 'admin', nome: 'Titolare' };

export const DURATA_SESSIONE_COLLABORATORE_MS = 8 * 60 * 60 * 1000;
export const DURATA_INVITO_MS = 48 * 60 * 60 * 1000;
export const SCONTO_MASSIMO_PREDEFINITO = 10;
export const GIORNI_INATTIVITA = 60;
export const MESI_REGISTRO = 12;

export const archivioCollaboratori = () => getStore({ name: 'collaboratori', consistency: 'strong' });
const archivioImpostazioni = () => getStore({ name: 'sicurezza', consistency: 'strong' });
export const archivioRegistro = () => getStore({ name: 'registro-attivita', consistency: 'strong' });

export const idCollaboratore = (email: string) => createHash('sha256').update(`collaboratore:${email.trim().toLowerCase()}`).digest('hex').slice(0, 24);

export const leggiCollaboratore = async (id: unknown) =>
  typeof id === 'string' && /^[a-f0-9]{24}$/.test(id) ? ((await archivioCollaboratori().get(id, { type: 'json' })) as Collaboratore | null) : null;
export const salvaCollaboratore = (c: Collaboratore) => archivioCollaboratori().setJSON(c.id, c);

export async function elencoCollaboratori(): Promise<Collaboratore[]> {
  const a = archivioCollaboratori();
  const { blobs } = await a.list();
  const tutti = await Promise.all(blobs.map((b) => a.get(b.key, { type: 'json' }) as Promise<Collaboratore | null>));
  return tutti.filter((c): c is Collaboratore => !!c).sort((x, y) => x.nome.localeCompare(y.nome, 'it'));
}

/** Dati sicuri da mostrare nel pannello (mai password né segreti) */
export const pubblico = (c: Collaboratore) => ({
  id: c.id,
  nome: c.nome,
  email: c.email,
  attivo: c.attivo,
  creato: c.creato,
  ultimoAccesso: c.ultimoAccesso,
  telefono: c.telefono,
  scontoMassimo: c.scontoMassimo,
  inattivo: !!c.inattivo,
  stato: !c.attivo ? 'disattivato' : c.passwordHash && c.dueFattori?.attivo ? 'attivo' : 'invitato',
});

/** Account attivato che non entra da più di GIORNI_INATTIVITA giorni (contano anche creazione e riattivazione) */
export function inattivoDaTroppo(c: Collaboratore, adesso = Date.now()): boolean {
  if (!c.attivo || !c.passwordHash || !c.dueFattori?.attivo) return false;
  const ultimo = Math.max(...[c.ultimoAccesso, c.riattivato, c.creato].map((d) => (d ? Date.parse(d) : 0)));
  return adesso - ultimo > GIORNI_INATTIVITA * 86_400_000;
}

/** Sospende l'account per inattività: le sessioni aperte decadono */
export function sospendi(c: Collaboratore) {
  c.attivo = false;
  c.inattivo = true;
  c.versione += 1;
}

export const improntaDispositivo = (id: unknown) =>
  typeof id === 'string' && /^[\w-]{8,64}$/.test(id) ? createHash('sha256').update(`dispositivo:${id}`).digest('hex').slice(0, 24) : undefined;

// ——— impostazioni decise dal titolare ———

export interface ImpostazioniCollaboratori {
  /** sconto massimo (in %) che un collaboratore può applicare senza approvazione */
  scontoMassimo: number;
  /** imponibile (€, IVA esclusa) oltre il quale serve sempre l'approvazione; null = nessun limite */
  sogliaImporto: number | null;
  /** importo massimo (€, IVA esclusa) di una voce libera, cioè non presa dal catalogo; null = nessun limite */
  vociLibereMassimo: number | null;
  /** "subito": un'email per ogni preventivo inviato; "riepilogo": una sola email al mattino con l'attività del giorno prima */
  avvisi: 'subito' | 'riepilogo';
}
const CHIAVE_IMPOSTAZIONI = 'impostazioni-collaboratori';
export async function leggiImpostazioni(): Promise<ImpostazioniCollaboratori> {
  const salvate = (await archivioImpostazioni().get(CHIAVE_IMPOSTAZIONI, { type: 'json' })) as Partial<ImpostazioniCollaboratori> | null;
  return {
    scontoMassimo: salvate?.scontoMassimo ?? SCONTO_MASSIMO_PREDEFINITO,
    sogliaImporto: salvate?.sogliaImporto ?? null,
    vociLibereMassimo: salvate?.vociLibereMassimo ?? null,
    avvisi: salvate?.avvisi === 'riepilogo' ? 'riepilogo' : 'subito',
  };
}
export const salvaImpostazioni = (i: ImpostazioniCollaboratori) => archivioImpostazioni().setJSON(CHIAVE_IMPOSTAZIONI, i);

/** Coefficienti di leasing, noleggio e prestito usati nei preventivi */
const CHIAVE_COEFFICIENTI = 'coefficienti-finanziamento';
export const leggiTabelle = async (): Promise<TabellaCoefficienti[]> =>
  ((await archivioImpostazioni().get(CHIAVE_COEFFICIENTI, { type: 'json' })) as { tabelle: TabellaCoefficienti[] } | null)?.tabelle ?? TABELLE_VUOTE;
export const salvaTabelle = (tabelle: TabellaCoefficienti[]) => archivioImpostazioni().setJSON(CHIAVE_COEFFICIENTI, { tabelle });

// ——— gettoni di accesso e inviti ———

/** chiave legata alla password del titolare: cambiandola si chiudono anche le sessioni dei collaboratori */
const firma = (dati: string) => createHmac('sha256', `${variabile('ADMIN_PASSWORD')}|collaboratori`).update(dati).digest('base64url');

function uguali(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function creaGettoneCollaboratore(c: Collaboratore, adesso = Date.now()): string {
  const dati = `c.${c.id}.${c.versione}.${adesso + DURATA_SESSIONE_COLLABORATORE_MS}`;
  return `${dati}.${firma(dati)}`;
}

/** Il collaboratore del gettone, se il gettone è integro, non scaduto e l'account è ancora attivo */
export async function collaboratoreDaGettone(gettone: unknown, adesso = Date.now()): Promise<Collaboratore | null> {
  if (typeof gettone !== 'string') return null;
  const [prefisso, id, versione, scadenza, valore] = gettone.split('.');
  if (prefisso !== 'c' || !id || !versione || !scadenza || !valore || !(Number(scadenza) >= adesso)) return null;
  if (!uguali(valore, firma(`c.${id}.${versione}.${scadenza}`))) return null;
  const c = await leggiCollaboratore(id);
  if (!c?.attivo || c.versione !== Number(versione) || !c.passwordHash || !c.dueFattori?.attivo) return null;
  return c;
}

const improntaInvito = (codice: string) => createHash('sha256').update(`invito:${codice}`).digest('hex');

/** Nuovo invito (o reinvito): azzera password e verifica in due passaggi, chiude le sessioni aperte */
export function preparaInvito(c: Collaboratore, adesso = Date.now()): string {
  const codice = randomBytes(24).toString('base64url');
  c.invito = { impronta: improntaInvito(codice), scadenza: adesso + DURATA_INVITO_MS };
  delete c.passwordHash;
  delete c.dueFattori;
  c.versione += 1;
  return `${c.id}.${codice}`;
}

export async function collaboratoreDaInvito(link: unknown, adesso = Date.now()): Promise<Collaboratore | null> {
  if (typeof link !== 'string') return null;
  const [id, codice] = link.split('.');
  if (!id || !codice) return null;
  const c = await leggiCollaboratore(id);
  if (!c?.attivo || !c.invito || c.invito.scadenza < adesso) return null;
  return uguali(c.invito.impronta, improntaInvito(codice)) ? c : null;
}

// ——— permessi ———

/** Azioni del pannello consentite a un collaboratore: tutto il resto è solo del titolare */
const AZIONI_COLLABORATORE = new Set([
  'chi-sono',
  // ordini in sola lettura
  'elenco',
  // preventivi: solo i propri
  'preventivi-elenco',
  'preventivo-leggi',
  'preventivo-strumenti',
  'preventivo-salva',
  'preventivo-pdf',
  'preventivo-annulla',
  'preventivo-accettato',
  // messaggi dal sito e assistenza
  'messaggi-elenco',
  'messaggio-aggiorna',
  'assistenza-elenco',
  'assistenza-aggiorna',
  'prendi-in-carico',
  // il proprio account
  'mio-account',
  'mio-account-salva',
  'cambia-password',
]);

export const puo = (u: Utente, azione: string) => u.ruolo === 'admin' || AZIONI_COLLABORATORE.has(azione);

/** Un collaboratore vede e modifica solo i preventivi che ha creato lui */
export const preventivoVisibile = (u: Utente, p: Preventivo) => u.ruolo === 'admin' || p.creatoDa?.id === u.id;

/**
 * Sconto effettivo più alto del preventivo, in %: conta sia lo sconto scritto sulla riga sia un
 * prezzo abbassato rispetto al listino del sito (per i prodotti del catalogo).
 */
export function scontoEffettivo(p: Preventivo, listino: Record<string, number | null | undefined>): number {
  let massimo = 0;
  for (const r of p.righe) {
    massimo = Math.max(massimo, r.sconto ?? 0);
    const prezzoSito = r.id ? listino[r.id] : undefined;
    if (prezzoSito && prezzoSito > 0) {
      // listino del sito e preventivo sono entrambi IVA esclusa
      const listinoNettoCent = Math.round(prezzoSito * 100);
      if (r.nettoCent < listinoNettoCent) massimo = Math.max(massimo, (1 - r.nettoCent / listinoNettoCent) * 100);
    }
  }
  return Math.round(massimo * 10) / 10;
}

const pct = (n: number) => `${String(n).replace('.', ',')}%`;
const eur = (n: number) => `${n.toLocaleString('it-IT', { minimumFractionDigits: 0, maximumFractionDigits: 2 })} €`;

/**
 * Perché il preventivo di un collaboratore deve passare dal titolare: sconto oltre il massimo,
 * importo oltre la soglia, voci scritte a mano troppo care. Vuoto = si può scaricare e inviare.
 */
export function motiviApprovazione(
  p: Preventivo,
  listino: Record<string, number | null | undefined>,
  imp: ImpostazioniCollaboratori,
  scontoMassimo = imp.scontoMassimo,
): { sconto: number; motivi: string[] } {
  const sconto = scontoEffettivo(p, listino);
  const motivi: string[] = [];
  if (sconto > scontoMassimo) motivi.push(`sconto del ${pct(sconto)} (massimo ${pct(scontoMassimo)})`);
  if (imp.sogliaImporto != null && p.imponibileCent > imp.sogliaImporto * 100)
    motivi.push(`importo di ${eur(p.imponibileCent / 100)} + IVA (oltre ${eur(imp.sogliaImporto)})`);
  if (imp.vociLibereMassimo != null) {
    const care = p.righe.filter((r) => !(r.id && listino[r.id]) && r.totaleNettoCent > imp.vociLibereMassimo! * 100);
    if (care.length) motivi.push(`${care.length === 1 ? 'voce libera' : `${care.length} voci libere`} oltre ${eur(imp.vociLibereMassimo)} (${care.map((r) => r.titolo).join(', ')})`);
  }
  return { sconto, motivi };
}

/** Impronta di righe e spedizione: se cambia, un'approvazione già data non vale più */
export const impronta = (p: Preventivo) =>
  createHash('sha256')
    .update(JSON.stringify([p.righe.map((r) => [r.id, r.titolo, r.quantita, r.nettoCent, r.sconto ?? 0]), p.spedizioneNettoCent]))
    .digest('hex')
    .slice(0, 16);

// ——— registro attività ———

export interface VoceRegistro {
  data: string;
  chi: { id: string; nome: string; ruolo: Utente['ruolo'] };
  azione: string;
  dettaglio?: string;
  ip?: string;
}

export async function registra(u: Utente, azione: string, dettaglio?: string, ip?: string, adesso = new Date()) {
  const voce: VoceRegistro = { data: adesso.toISOString(), chi: { id: u.id, nome: u.nome, ruolo: u.ruolo }, azione, ...(dettaglio && { dettaglio }), ...(ip && { ip }) };
  // chiave ordinabile per data, con un pezzo casuale per non sovrascrivere azioni nello stesso istante
  await archivioRegistro().setJSON(`${voce.data}-${randomBytes(3).toString('hex')}`, voce);
}

export async function leggiRegistro(limite = 300, adesso = new Date()): Promise<VoceRegistro[]> {
  const a = archivioRegistro();
  const { blobs } = await a.list();
  const chiavi = blobs.map((b) => b.key).sort();
  // si tengono solo gli ultimi MESI_REGISTRO mesi: dentro ci sono anche gli indirizzi IP
  const limiteData = new Date(adesso);
  limiteData.setMonth(limiteData.getMonth() - MESI_REGISTRO);
  const vecchie = chiavi.filter((k) => k < limiteData.toISOString());
  await Promise.all(vecchie.map((k) => a.delete(k)));
  const ultime = chiavi
    .filter((k) => k >= limiteData.toISOString())
    .reverse()
    .slice(0, limite);
  const voci = await Promise.all(ultime.map((k) => a.get(k, { type: 'json' }) as Promise<VoceRegistro | null>));
  return voci.filter((v): v is VoceRegistro => !!v);
}

/** Voci del registro da una data in poi (per il riepilogo del mattino) */
export async function registroDal(dal: Date): Promise<VoceRegistro[]> {
  const a = archivioRegistro();
  const { blobs } = await a.list();
  const chiavi = blobs.map((b) => b.key).filter((k) => k >= dal.toISOString()).sort();
  const voci = await Promise.all(chiavi.map((k) => a.get(k, { type: 'json' }) as Promise<VoceRegistro | null>));
  return voci.filter((v): v is VoceRegistro => !!v);
}
