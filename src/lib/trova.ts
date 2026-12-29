/**
 * "Trova il dispositivo giusto": indicazioni generali per orientarsi tra le apparecchiature,
 * per sottocategoria. Non è un consiglio clinico: il sito invita sempre alla consulenza.
 */
export const ESIGENZE = [
  { id: 'muscoli', nome: 'Contratture e dolori muscolari', dettaglio: 'tensioni, lesioni muscolari, recupero sportivo', pesi: { Tecarterapia: 3, Elettroterapia: 2, Laserterapia: 1 } },
  { id: 'articolazioni', nome: 'Articolazioni, tendini e legamenti', dettaglio: 'tendinopatie, distorsioni, artrosi', pesi: { Tecarterapia: 3, Laserterapia: 3, 'Onde d’urto': 2, Ultrasuoni: 2, Magnetoterapia: 1 } },
  { id: 'dolore', nome: 'Dolore acuto e cronico', dettaglio: 'lombalgie, cervicalgie, nevralgie', pesi: { Elettroterapia: 2, Laserterapia: 2, Tecarterapia: 2 } },
  { id: 'edemi', nome: 'Edemi, gonfiori e circolazione', dettaglio: 'linfodrenaggio, post-operatorio, gambe pesanti', pesi: { Pressoterapia: 3, Tecarterapia: 2, Magnetoterapia: 1 } },
  { id: 'rinforzo', nome: 'Rinforzo e rieducazione muscolare', dettaglio: 'ipotrofia, riabilitazione dopo un intervento', pesi: { Elettroterapia: 3, 'Stimolazione magnetica': 1 } },
  { id: 'ossa', nome: 'Fratture e tessuto osseo', dettaglio: 'consolidamento delle fratture, osteoporosi', pesi: { Magnetoterapia: 3, Laserterapia: 1 } },
] as const;
export type IdEsigenza = (typeof ESIGENZE)[number]['id'];

export const BUDGET = [
  { id: 'fino-1500', nome: 'Fino a 1.500 €', minimo: 0, massimo: 1500 },
  { id: 'fino-5000', nome: '1.500 – 5.000 €', minimo: 1500, massimo: 5000 },
  { id: 'oltre', nome: 'Oltre 5.000 €', minimo: 5000, massimo: Infinity },
  { id: 'qualsiasi', nome: 'Non lo so ancora', minimo: 0, massimo: Infinity },
] as const;
export type IdBudget = (typeof BUDGET)[number]['id'];

export interface Candidato {
  id: string;
  sottocategoria: string;
  /** prezzo IVA esclusa; assente = su richiesta */
  prezzo?: number;
  disponibile: boolean;
  /** pensato per la casa */
  domiciliare?: boolean;
}

export type Luogo = 'studio' | 'casa';

export const MASSIMO_RISULTATI = 3;

/**
 * Una consigliata e due alternative. La prima alternativa è un'altra tecnologia, se ce n'è una adatta:
 * tre modelli quasi uguali non aiutano a decidere.
 */
export function classifica(candidati: Candidato[], esigenze: IdEsigenza[], budget: IdBudget, luogo: Luogo = 'studio'): Candidato[] {
  const { minimo, massimo } = BUDGET.find((b) => b.id === budget) ?? { minimo: 0, massimo: Infinity };
  // a chi ha 3.000 € non si propone per prima una macchina da 1.200
  const sotto = (c: Candidato) => Number(c.prezzo !== undefined && c.prezzo < minimo);
  const punteggio = (c: Candidato) =>
    esigenze.reduce((s, e) => s + ((ESIGENZE.find((x) => x.id === e)?.pesi as Record<string, number>)[c.sottocategoria] ?? 0), 0);
  const fuoriPosto = (c: Candidato) => Number(!!c.domiciliare !== (luogo === 'casa'));
  const ordine = candidati
    .map((c) => ({ c, punti: punteggio(c) }))
    // nel budget (i prezzi su richiesta restano: si valuta insieme), adatte e ordinabili
    .filter(({ c, punti }) => punti > 0 && c.disponibile && (c.prezzo === undefined || c.prezzo <= massimo))
    .sort((a, b) => fuoriPosto(a.c) - fuoriPosto(b.c) || sotto(a.c) - sotto(b.c) || b.punti - a.punti || (a.c.prezzo ?? Infinity) - (b.c.prezzo ?? Infinity))
    .map(({ c }) => c);
  const [prima, ...resto] = ordine;
  if (!prima) return [];
  const altraTecnologia = resto.find((c) => c.sottocategoria !== prima.sottocategoria);
  return [prima, ...(altraTecnologia ? [altraTecnologia] : []), ...resto.filter((c) => c !== altraTecnologia)].slice(0, MASSIMO_RISULTATI);
}

/** Perché è la prima: solo fatti che si possono controllare */
export function motivi(c: Candidato, esigenze: IdEsigenza[], budget: IdBudget, luogo: Luogo = 'studio'): string[] {
  const adatte = ESIGENZE.filter((e) => esigenze.includes(e.id) && (e.pesi as Record<string, number>)[c.sottocategoria]);
  const massimo = BUDGET.find((b) => b.id === budget)?.massimo ?? Infinity;
  return [
    `${c.sottocategoria}: si usa per ${adatte.map((e) => e.nome[0].toLowerCase() + e.nome.slice(1)).join('; ')}`,
    c.prezzo === undefined ? 'Il prezzo è su richiesta: te lo diciamo subito' : budget !== 'qualsiasi' && c.prezzo <= massimo ? 'Rientra nel tuo budget' : '',
    luogo === 'casa' && c.domiciliare ? 'È pensata per l’uso a casa' : '',
  ].filter(Boolean);
}
