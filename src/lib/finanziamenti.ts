/**
 * Leasing, noleggio operativo e prestito personale nei preventivi: stessi conti nel pannello (mentre si
 * scrive) e sul server (quando si salva e si crea il PDF). Importi in centesimi, rate mensili posticipate.
 *
 * Coefficiente = rata mensile ogni 100 € finanziati: 10.000 € con coefficiente 3,25 → 325 € al mese.
 */

export const TIPI_FINANZIAMENTO = {
  leasing: { nome: 'Leasing', rata: 'Canone', ivaEsclusa: true },
  noleggio: { nome: 'Noleggio operativo', rata: 'Canone', ivaEsclusa: true },
  prestito: { nome: 'Prestito personale', rata: 'Rata', ivaEsclusa: false },
} as const;
export type TipoFinanziamento = keyof typeof TIPI_FINANZIAMENTO;

export interface RigaCoefficiente {
  mesi: number;
  /** importo finanziato massimo in euro per cui vale; null = senza limite */
  finoA: number | null;
  /** null = ancora da compilare */
  coefficiente: number | null;
}

/** Tabella predefinita, salvata nelle impostazioni del pannello */
export interface TabellaCoefficienti {
  id: string;
  nome: string;
  tipo: TipoFinanziamento;
  /** percentuali sull'importo */
  anticipo: number;
  riscatto: number;
  /** euro */
  speseIniziali: number;
  speseRata: number;
  righe: RigaCoefficiente[];
}

/** Soluzione inserita in un preventivo. Il coefficiente resta scritto qui: cambiare le tabelle non tocca i preventivi già fatti */
export interface Finanziamento {
  tipo: TipoFinanziamento;
  /** tabella da cui viene il coefficiente; vuoto = scritto a mano */
  tabella: string;
  mesi: number;
  coefficiente: number;
  /** euro; null = tutto il preventivo */
  importo: number | null;
  /** cosa si finanzia, quando l'importo è scritto a mano */
  descrizione: string;
  anticipo: number;
  riscatto: number;
  speseIniziali: number;
  speseRata: number;
  /** aggiunge al PDF il piano rata per rata */
  pianoInPdf: boolean;
}

export interface RataPiano {
  numero: number;
  rataCent: number;
  /** solo leasing e prestito: il noleggio non rimborsa un capitale */
  capitaleCent?: number;
  interessiCent?: number;
  /** debito residuo (leasing e prestito) o canoni ancora da pagare (noleggio) */
  residuoCent: number;
  pagatoCent: number;
}

export interface CalcoloFinanziamento {
  importoCent: number;
  anticipoCent: number;
  finanziatoCent: number;
  riscattoCent: number;
  rataCent: number;
  /** anticipo, rate, riscatto e spese */
  totaleCent: number;
  interessiCent?: number;
  /** tasso annuo ricavato dal coefficiente, in % */
  tan?: number;
  /** solo prestito, spese comprese */
  taeg?: number;
  piano: RataPiano[];
  /** il conto torna ma il coefficiente sembra scritto in un'altra unità */
  avviso?: string;
}

export const TABELLE_VUOTE: TabellaCoefficienti[] = (Object.keys(TIPI_FINANZIAMENTO) as TipoFinanziamento[]).map((tipo) => ({
  id: tipo,
  nome: TIPI_FINANZIAMENTO[tipo].nome,
  tipo,
  anticipo: 0,
  riscatto: tipo === 'leasing' ? 1 : 0,
  speseIniziali: 0,
  speseRata: 0,
  righe: [24, 36, 48, 60].map((mesi) => ({ mesi, finoA: null, coefficiente: null })),
}));

export const MESI_MASSIMI = 180;

/** Coefficiente della tabella per durata e importo finanziato: vale il primo scaglione che lo contiene */
export function coefficienteDaTabella(t: TabellaCoefficienti, mesi: number, finanziatoEuro: number): number | null {
  const adatte = t.righe
    .filter((r) => r.mesi === mesi && r.coefficiente && finanziatoEuro <= (r.finoA ?? Infinity))
    .sort((a, b) => (a.finoA ?? Infinity) - (b.finoA ?? Infinity));
  return adatte[0]?.coefficiente ?? null;
}

/** Tasso mensile per cui `capitale` = rate + importo finale attualizzati (cercato per bisezione); null se le rate non lo coprono */
function tassoMensile(capitale: number, rata: number, mesi: number, finale: number): number | null {
  const valore = (i: number) => (i === 0 ? rata * mesi : (rata * (1 - (1 + i) ** -mesi)) / i) + finale * (1 + i) ** -mesi;
  if (!(capitale > 0) || valore(0) < capitale) return null;
  let basso = 0;
  let alto = 1;
  while (valore(alto) > capitale && alto < 1000) alto *= 2;
  for (let n = 0; n < 100; n++) {
    const medio = (basso + alto) / 2;
    if (valore(medio) > capitale) basso = medio;
    else alto = medio;
  }
  return (basso + alto) / 2;
}

const due = (n: number) => Math.round(n * 100) / 100;

/** `base`: totali del preventivo. Leasing e noleggio si calcolano sull'imponibile, il prestito sul totale con IVA */
export function calcolaFinanziamento(f: Finanziamento, base: { imponibileCent: number; totaleCent: number }): CalcoloFinanziamento | { errore: string } {
  const { ivaEsclusa } = TIPI_FINANZIAMENTO[f.tipo];
  const importoCent = f.importo != null ? Math.round(f.importo * 100) : ivaEsclusa ? base.imponibileCent : base.totaleCent;
  if (!(importoCent > 0)) return { errore: f.importo != null ? 'Scrivi l’importo da finanziare.' : 'Aggiungi i prodotti con il prezzo.' };
  if (!(f.mesi >= 1 && f.mesi <= MESI_MASSIMI && Number.isInteger(f.mesi))) return { errore: `Scrivi la durata in mesi (da 1 a ${MESI_MASSIMI}).` };
  if (!(f.coefficiente > 0 && f.coefficiente <= 200)) return { errore: 'Manca il coefficiente.' };
  if (!(f.anticipo >= 0 && f.anticipo < 100)) return { errore: 'L’anticipo va da 0 a 99%.' };
  if (!(f.riscatto >= 0 && f.riscatto < 100)) return { errore: 'Il riscatto va da 0 a 99%.' };
  if (!(f.speseIniziali >= 0 && f.speseRata >= 0)) return { errore: 'Controlla le spese.' };

  const { mesi } = f;
  const anticipoCent = Math.round((importoCent * f.anticipo) / 100);
  const finanziatoCent = importoCent - anticipoCent;
  const riscattoCent = f.tipo === 'leasing' ? Math.round((importoCent * f.riscatto) / 100) : 0;
  const rataCent = Math.round((finanziatoCent * f.coefficiente) / 100);
  const speseInizialiCent = Math.round(f.speseIniziali * 100);
  const speseRataCent = Math.round(f.speseRata * 100);
  const comune = {
    importoCent,
    anticipoCent,
    finanziatoCent,
    riscattoCent,
    rataCent,
    totaleCent: anticipoCent + speseInizialiCent + (rataCent + speseRataCent) * mesi + riscattoCent,
  };
  const numeri = Array.from({ length: mesi }, (_, k) => k + 1);

  if (f.tipo === 'noleggio') {
    const rapporto = (rataCent * mesi) / finanziatoCent;
    return {
      ...comune,
      piano: numeri.map((numero) => ({ numero, rataCent, residuoCent: rataCent * (mesi - numero), pagatoCent: rataCent * numero })),
      ...((rapporto < 0.5 || rapporto > 3) && { avviso: 'Controlla il coefficiente: il totale dei canoni è molto lontano dal valore del bene.' }),
    };
  }

  const i = tassoMensile(finanziatoCent, rataCent, mesi, riscattoCent);
  if (i === null) return { errore: 'Coefficiente troppo basso: le rate non coprono l’importo finanziato.' };
  let prima = finanziatoCent;
  const piano = numeri.map((numero): RataPiano => {
    // il residuo si ricava ogni volta dalla formula: gli arrotondamenti non si accumulano e l'ultimo torna esatto
    const crescita = (1 + i) ** numero;
    const residuoCent =
      numero === mesi ? riscattoCent : Math.round(finanziatoCent * crescita - (i < 1e-12 ? rataCent * numero : (rataCent * (crescita - 1)) / i));
    const capitaleCent = prima - residuoCent;
    prima = residuoCent;
    return { numero, rataCent, capitaleCent, interessiCent: rataCent - capitaleCent, residuoCent, pagatoCent: rataCent * numero };
  });
  const tan = due(i * 1200);
  const conSpese = f.tipo === 'prestito' ? tassoMensile(finanziatoCent - speseInizialiCent, rataCent + speseRataCent, mesi, 0) : null;
  return {
    ...comune,
    interessiCent: rataCent * mesi + riscattoCent - finanziatoCent,
    tan,
    ...(conSpese !== null && { taeg: due(((1 + conSpese) ** 12 - 1) * 100) }),
    piano,
    ...(tan > 40 && { avviso: `Controlla il coefficiente: corrisponde a un tasso del ${String(tan).replace('.', ',')}% annuo.` }),
  };
}

// ——— dati in arrivo dal browser, ripuliti ———

const numero = (v: unknown, predefinito = 0) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : predefinito;
};
const testo = (v: unknown, massimo: number) => (typeof v === 'string' ? v.trim().slice(0, massimo) : '');
const idPulito = (v: unknown) => (typeof v === 'string' && /^[\w-]{1,40}$/.test(v) ? v : '');
const tipoValido = (v: unknown): v is TipoFinanziamento => typeof v === 'string' && Object.hasOwn(TIPI_FINANZIAMENTO, v);
const elenco = (v: unknown, massimo: number) =>
  (Array.isArray(v) ? v : []).slice(0, massimo).filter((x): x is Record<string, unknown> => !!x && typeof x === 'object');

export const pulisciFinanziamenti = (v: unknown): Finanziamento[] =>
  elenco(v, 8)
    .filter((f) => tipoValido(f.tipo))
    .map((f) => ({
      tipo: f.tipo as TipoFinanziamento,
      tabella: idPulito(f.tabella),
      mesi: numero(f.mesi, NaN),
      coefficiente: numero(f.coefficiente, NaN),
      importo: f.importo == null ? null : numero(f.importo, NaN),
      descrizione: testo(f.descrizione, 200),
      anticipo: numero(f.anticipo, NaN),
      riscatto: f.tipo === 'leasing' ? numero(f.riscatto, NaN) : 0,
      speseIniziali: numero(f.speseIniziali, NaN),
      speseRata: numero(f.speseRata, NaN),
      pianoInPdf: f.pianoInPdf === true,
    }));

/** Tabelle dalle impostazioni; una stringa = cosa c'è da correggere */
export function pulisciTabelle(v: unknown): TabellaCoefficienti[] | string {
  const tabelle: TabellaCoefficienti[] = [];
  for (const t of elenco(v, 30)) {
    const nome = testo(t.nome, 80);
    if (!nome || !tipoValido(t.tipo)) return 'Ogni tabella deve avere un nome e un tipo.';
    const [anticipo, riscatto, speseIniziali, speseRata] = [t.anticipo, t.riscatto, t.speseIniziali, t.speseRata].map((n) => numero(n));
    if (![anticipo, riscatto].every((n) => n >= 0 && n < 100) || speseIniziali < 0 || speseRata < 0) return `${nome}: controlla anticipo, riscatto e spese.`;
    const righe: RigaCoefficiente[] = [];
    for (const r of elenco(t.righe, 200)) {
      const mesi = numero(r.mesi, NaN);
      const finoA = r.finoA == null || r.finoA === '' ? null : numero(r.finoA, NaN);
      const coefficiente = r.coefficiente == null || r.coefficiente === '' ? null : numero(r.coefficiente, NaN);
      if (!(Number.isInteger(mesi) && mesi >= 1 && mesi <= MESI_MASSIMI)) return `${nome}: la durata va da 1 a ${MESI_MASSIMI} mesi.`;
      if (finoA !== null && !(finoA > 0)) return `${nome}, ${mesi} mesi: l’importo massimo non è valido.`;
      if (coefficiente !== null && !(coefficiente > 0 && coefficiente <= 200)) return `${nome}, ${mesi} mesi: il coefficiente non è valido.`;
      if (righe.some((x) => x.mesi === mesi && x.finoA === finoA)) return `${nome}: la durata di ${mesi} mesi è scritta due volte per lo stesso importo.`;
      righe.push({ mesi, finoA, coefficiente });
    }
    righe.sort((a, b) => a.mesi - b.mesi || (a.finoA ?? Infinity) - (b.finoA ?? Infinity));
    let id = idPulito(t.id) || `tabella-${tabelle.length + 1}`;
    while (tabelle.some((x) => x.id === id)) id = `${id.slice(0, 36)}-2`;
    tabelle.push({ id, nome, tipo: t.tipo, anticipo, riscatto: t.tipo === 'leasing' ? riscatto : 0, speseIniziali, speseRata, righe });
  }
  return tabelle;
}
