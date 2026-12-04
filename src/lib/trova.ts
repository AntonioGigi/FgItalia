/**
 * "Trova il dispositivo giusto": indicazioni generali per orientarsi tra le apparecchiature,
 * per sottocategoria. Non è un consiglio clinico: il sito invita sempre alla consulenza.
 */
export const ESIGENZE = [
  { id: 'muscoli', nome: 'Contratture e dolori muscolari', dettaglio: 'tensioni, lesioni muscolari, recupero sportivo', pesi: { Tecarterapia: 3, Elettroterapia: 2, Laserterapia: 1 } },
  { id: 'articolazioni', nome: 'Articolazioni, tendini e legamenti', dettaglio: 'tendinopatie, distorsioni, artrosi', pesi: { Tecarterapia: 3, Laserterapia: 3, Ultrasuoni: 2, Magnetoterapia: 1 } },
  { id: 'dolore', nome: 'Dolore acuto e cronico', dettaglio: 'lombalgie, cervicalgie, nevralgie', pesi: { Elettroterapia: 2, Laserterapia: 2, Tecarterapia: 2 } },
  { id: 'edemi', nome: 'Edemi, gonfiori e circolazione', dettaglio: 'linfodrenaggio, post-operatorio, gambe pesanti', pesi: { Pressoterapia: 3, Tecarterapia: 2, Magnetoterapia: 1 } },
  { id: 'rinforzo', nome: 'Rinforzo e rieducazione muscolare', dettaglio: 'ipotrofia, riabilitazione dopo un intervento', pesi: { Elettroterapia: 3 } },
  { id: 'ossa', nome: 'Fratture e tessuto osseo', dettaglio: 'consolidamento delle fratture, osteoporosi', pesi: { Magnetoterapia: 3, Laserterapia: 1 } },
] as const;
export type IdEsigenza = (typeof ESIGENZE)[number]['id'];

export const BUDGET = [
  { id: 'fino-1500', nome: 'Fino a 1.500 €', massimo: 1500 },
  { id: 'fino-5000', nome: '1.500 – 5.000 €', massimo: 5000 },
  { id: 'oltre', nome: 'Oltre 5.000 €', massimo: Infinity },
  { id: 'qualsiasi', nome: 'Non lo so ancora', massimo: Infinity },
] as const;
export type IdBudget = (typeof BUDGET)[number]['id'];

export interface Candidato {
  id: string;
  sottocategoria: string;
  /** prezzo IVA esclusa; assente = su richiesta */
  prezzo?: number;
  disponibile: boolean;
}

export const MASSIMO_RISULTATI = 6;

/** Le apparecchiature più adatte, dalla più alla meno indicata (al massimo 6) */
export function classifica(candidati: Candidato[], esigenze: IdEsigenza[], budget: IdBudget): Candidato[] {
  const massimo = BUDGET.find((b) => b.id === budget)?.massimo ?? Infinity;
  const punteggio = (c: Candidato) =>
    esigenze.reduce((s, e) => s + ((ESIGENZE.find((x) => x.id === e)?.pesi as Record<string, number>)[c.sottocategoria] ?? 0), 0);
  return candidati
    .map((c) => ({ c, punti: punteggio(c) }))
    // nel budget (i prezzi su richiesta restano: si valuta insieme), adatte e ordinabili
    .filter(({ c, punti }) => punti > 0 && c.disponibile && (c.prezzo === undefined || c.prezzo <= massimo))
    .sort((a, b) => b.punti - a.punti || (a.c.prezzo ?? Infinity) - (b.c.prezzo ?? Infinity))
    .slice(0, MASSIMO_RISULTATI)
    .map(({ c }) => c);
}
