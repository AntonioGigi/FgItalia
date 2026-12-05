import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from "node:crypto";
import { getStore } from "./archivio";
import { variabile } from "./ambiente";
import type { DueFattori } from "./dueFattori";
import type { Preventivo } from "./pratiche";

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
}

/** Chi sta usando il pannello */
export type Utente =
  | { ruolo: "admin"; id: "admin"; nome: string }
  | { ruolo: "collaboratore"; id: string; nome: string; email: string };

export const TITOLARE: Utente = {
  ruolo: "admin",
  id: "admin",
  nome: "Titolare",
};

export const DURATA_SESSIONE_COLLABORATORE_MS = 8 * 60 * 60 * 1000;
export const DURATA_INVITO_MS = 48 * 60 * 60 * 1000;
export const SCONTO_MASSIMO_PREDEFINITO = 10;

export const archivioCollaboratori = () =>
  getStore({ name: "collaboratori", consistency: "strong" });
const archivioImpostazioni = () =>
  getStore({ name: "sicurezza", consistency: "strong" });
export const archivioRegistro = () =>
  getStore({ name: "registro-attivita", consistency: "strong" });

export const idCollaboratore = (email: string) =>
  createHash("sha256")
    .update(`collaboratore:${email.trim().toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);

export const leggiCollaboratore = async (id: unknown) =>
  typeof id === "string" && /^[a-f0-9]{24}$/.test(id)
    ? ((await archivioCollaboratori().get(id, {
        type: "json",
      })) as Collaboratore | null)
    : null;
export const salvaCollaboratore = (c: Collaboratore) =>
  archivioCollaboratori().setJSON(c.id, c);

export async function elencoCollaboratori(): Promise<Collaboratore[]> {
  const a = archivioCollaboratori();
  const { blobs } = await a.list();
  const tutti = await Promise.all(
    blobs.map(
      (b) => a.get(b.key, { type: "json" }) as Promise<Collaboratore | null>,
    ),
  );
  return tutti
    .filter((c): c is Collaboratore => !!c)
    .sort((x, y) => x.nome.localeCompare(y.nome, "it"));
}

/** Dati sicuri da mostrare nel pannello (mai password né segreti) */
export const pubblico = (c: Collaboratore) => ({
  id: c.id,
  nome: c.nome,
  email: c.email,
  attivo: c.attivo,
  creato: c.creato,
  ultimoAccesso: c.ultimoAccesso,
  stato: !c.attivo
    ? "disattivato"
    : c.passwordHash && c.dueFattori?.attivo
      ? "attivo"
      : "invitato",
});

// ——— impostazioni decise dal titolare ———

export interface ImpostazioniCollaboratori {
  /** sconto massimo (in %) che un collaboratore può applicare senza approvazione */
  scontoMassimo: number;
}
const CHIAVE_IMPOSTAZIONI = "impostazioni-collaboratori";
export async function leggiImpostazioni(): Promise<ImpostazioniCollaboratori> {
  const salvate = (await archivioImpostazioni().get(CHIAVE_IMPOSTAZIONI, {
    type: "json",
  })) as Partial<ImpostazioniCollaboratori> | null;
  return {
    scontoMassimo: salvate?.scontoMassimo ?? SCONTO_MASSIMO_PREDEFINITO,
  };
}
export const salvaImpostazioni = (i: ImpostazioniCollaboratori) =>
  archivioImpostazioni().setJSON(CHIAVE_IMPOSTAZIONI, i);

// ——— gettoni di accesso e inviti ———

/** chiave legata alla password del titolare: cambiandola si chiudono anche le sessioni dei collaboratori */
const firma = (dati: string) =>
  createHmac("sha256", `${variabile("ADMIN_PASSWORD")}|collaboratori`)
    .update(dati)
    .digest("base64url");

function uguali(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function creaGettoneCollaboratore(
  c: Collaboratore,
  adesso = Date.now(),
): string {
  const dati = `c.${c.id}.${c.versione}.${adesso + DURATA_SESSIONE_COLLABORATORE_MS}`;
  return `${dati}.${firma(dati)}`;
}

/** Il collaboratore del gettone, se il gettone è integro, non scaduto e l'account è ancora attivo */
export async function collaboratoreDaGettone(
  gettone: unknown,
  adesso = Date.now(),
): Promise<Collaboratore | null> {
  if (typeof gettone !== "string") return null;
  const [prefisso, id, versione, scadenza, valore] = gettone.split(".");
  if (
    prefisso !== "c" ||
    !id ||
    !versione ||
    !scadenza ||
    !valore ||
    !(Number(scadenza) >= adesso)
  )
    return null;
  if (!uguali(valore, firma(`c.${id}.${versione}.${scadenza}`))) return null;
  const c = await leggiCollaboratore(id);
  if (
    !c?.attivo ||
    c.versione !== Number(versione) ||
    !c.passwordHash ||
    !c.dueFattori?.attivo
  )
    return null;
  return c;
}

const improntaInvito = (codice: string) =>
  createHash("sha256").update(`invito:${codice}`).digest("hex");

/** Nuovo invito (o reinvito): azzera password e verifica in due passaggi, chiude le sessioni aperte */
export function preparaInvito(c: Collaboratore, adesso = Date.now()): string {
  const codice = randomBytes(24).toString("base64url");
  c.invito = {
    impronta: improntaInvito(codice),
    scadenza: adesso + DURATA_INVITO_MS,
  };
  delete c.passwordHash;
  delete c.dueFattori;
  c.versione += 1;
  return `${c.id}.${codice}`;
}

export async function collaboratoreDaInvito(
  link: unknown,
  adesso = Date.now(),
): Promise<Collaboratore | null> {
  if (typeof link !== "string") return null;
  const [id, codice] = link.split(".");
  if (!id || !codice) return null;
  const c = await leggiCollaboratore(id);
  if (!c?.attivo || !c.invito || c.invito.scadenza < adesso) return null;
  return uguali(c.invito.impronta, improntaInvito(codice)) ? c : null;
}

// ——— permessi ———

/** Azioni del pannello consentite a un collaboratore: tutto il resto è solo del titolare */
const AZIONI_COLLABORATORE = new Set([
  "chi-sono",
  // ordini in sola lettura
  "elenco",
  // preventivi: solo i propri
  "preventivi-elenco",
  "preventivo-leggi",
  "preventivo-strumenti",
  "preventivo-salva",
  "preventivo-pdf",
  "preventivo-annulla",
  // messaggi dal sito e assistenza
  "messaggi-elenco",
  "messaggio-aggiorna",
  "assistenza-elenco",
  "assistenza-aggiorna",
]);

export const puo = (u: Utente, azione: string) =>
  u.ruolo === "admin" || AZIONI_COLLABORATORE.has(azione);

/** Un collaboratore vede e modifica solo i preventivi che ha creato lui */
export const preventivoVisibile = (u: Utente, p: Preventivo) =>
  u.ruolo === "admin" || p.creatoDa?.id === u.id;

/**
 * Sconto effettivo più alto del preventivo, in %: conta sia lo sconto scritto sulla riga sia un
 * prezzo abbassato rispetto al listino del sito (per i prodotti del catalogo).
 */
export function scontoEffettivo(
  p: Preventivo,
  listino: Record<string, number | null | undefined>,
): number {
  let massimo = 0;
  for (const r of p.righe) {
    massimo = Math.max(massimo, r.sconto ?? 0);
    const prezzoSito = r.id ? listino[r.id] : undefined;
    if (prezzoSito && prezzoSito > 0) {
      // listino del sito e preventivo sono entrambi IVA esclusa
      const listinoNettoCent = Math.round(prezzoSito * 100);
      if (r.nettoCent < listinoNettoCent)
        massimo = Math.max(massimo, (1 - r.nettoCent / listinoNettoCent) * 100);
    }
  }
  return Math.round(massimo * 10) / 10;
}

/** Impronta di righe e spedizione: se cambia, un'approvazione già data non vale più */
export const impronta = (p: Preventivo) =>
  createHash("sha256")
    .update(
      JSON.stringify([
        p.righe.map((r) => [
          r.id,
          r.titolo,
          r.quantita,
          r.nettoCent,
          r.sconto ?? 0,
        ]),
        p.spedizioneNettoCent,
      ]),
    )
    .digest("hex")
    .slice(0, 16);

// ——— registro attività ———

export interface VoceRegistro {
  data: string;
  chi: { id: string; nome: string; ruolo: Utente["ruolo"] };
  azione: string;
  dettaglio?: string;
  ip?: string;
}

export async function registra(
  u: Utente,
  azione: string,
  dettaglio?: string,
  ip?: string,
  adesso = new Date(),
) {
  const voce: VoceRegistro = {
    data: adesso.toISOString(),
    chi: { id: u.id, nome: u.nome, ruolo: u.ruolo },
    azione,
    ...(dettaglio && { dettaglio }),
    ...(ip && { ip }),
  };
  // chiave ordinabile per data, con un pezzo casuale per non sovrascrivere azioni nello stesso istante
  await archivioRegistro().setJSON(
    `${voce.data}-${randomBytes(3).toString("hex")}`,
    voce,
  );
}

export async function leggiRegistro(limite = 300): Promise<VoceRegistro[]> {
  const a = archivioRegistro();
  const { blobs } = await a.list();
  const ultime = blobs
    .map((b) => b.key)
    .sort()
    .reverse()
    .slice(0, limite);
  const voci = await Promise.all(
    ultime.map(
      (k) => a.get(k, { type: "json" }) as Promise<VoceRegistro | null>,
    ),
  );
  return voci.filter((v): v is VoceRegistro => !!v);
}
