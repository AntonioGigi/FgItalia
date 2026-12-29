/**
 * Cosa dicono gli studi, per tipo di apparecchiatura: stessi dati e stesse fonti degli articoli in src/content/approfondimenti.
 * Si dicono anche i risultati sfavorevoli. Compare nelle schede che hanno "In breve".
 */
interface Studi {
  testo: string[];
  fonti: { titolo: string; link: string }[];
}
const pm = (n: number) => `https://pubmed.ncbi.nlm.nih.gov/${n}/`;
const OMS = { titolo: 'OMS, linea guida sulla lombalgia cronica primaria, 2023', link: 'https://cdn.who.int/media/docs/default-source/mca-documents/ageing/lbp/summary_who_guideline_lower-back-pain_brochure_v7.pdf' };

export const STUDI: Record<string, Studi> = {
  Tecarterapia: {
    testo: ['Una meta-analisi del 2022 trova meno dolore a 4 e a 8 settimane rispetto ai gruppi di controllo.', 'I singoli studi però sono molto diversi tra loro: il dato va letto con prudenza.'],
    fonti: [
      { titolo: 'Galen Medical Journal, 2022', link: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC9838110' },
      { titolo: 'Ferriero G e altri, 2020', link: 'https://irinsubria.uninsubria.it/handle/11383/2126220' },
    ],
  },
  Elettroterapia: {
    testo: ['Sulla TENS ci sono 381 studi: il dolore scende durante la seduta e subito dopo, con certezza moderata.', 'Per il mal di schiena cronico l’OMS consiglia di non usarla di routine.'],
    fonti: [{ titolo: 'Johnson MI e altri, BMJ Open, 2022', link: pm(35144946) }, OMS],
  },
  Laserterapia: {
    testo: [
      'Nell’artrosi di ginocchio il laser a bassa potenza aiuta quando si rispettano le dosi raccomandate.',
      'L’alta potenza riduce il dolore un po’ di più, ma la differenza è modesta e la certezza molto bassa.',
      'Nel mal di schiena cronico, aggiunto agli esercizi, uno studio del 2026 non trova differenze.',
    ],
    fonti: [
      { titolo: 'Stausholm MB e altri, BMJ Open, 2019', link: pm(31662383) },
      { titolo: 'de la Barra Ortiz HA e altri, Lasers in Medical Science, 2026', link: pm(41697446) },
      { titolo: 'Tomazoni SS e altri, Journal of Physiotherapy, 2026', link: pm(42864195) },
    ],
  },
  Magnetoterapia: {
    testo: ['Nell’artrosi una revisione del 2020 trova un miglioramento nel breve periodo.', 'Una del 2026, solo sul ginocchio, è più fredda: a un mese il dolore non migliora in modo significativo.'],
    fonti: [{ titolo: 'Yang X e altri, Physical Therapy, 2020', link: pm(32251502) }, { titolo: 'Chang YS e altri, Medicina, 2026', link: pm(42075549) }],
  },
  'Onde d’urto': {
    testo: ['Il caso più solido è la fascite plantare: nel medio e lungo periodo riducono il dolore rispetto al controllo.', 'Sulla cuffia dei rotatori il beneficio è troppo piccolo perché il paziente lo senta.'],
    fonti: [{ titolo: 'Guimarães JS e altri, Clinical Rehabilitation, 2023', link: pm(36571559) }, { titolo: 'Surace SJ e altri, Cochrane, 2020', link: pm(32128761) }],
  },
  Ultrasuoni: {
    testo: ['Per il mal di schiena cronico Cochrane trova poca o nessuna differenza rispetto agli ultrasuoni finti.', 'Per altri disturbi vanno cercate le prove caso per caso.'],
    fonti: [{ titolo: 'Ebadi S e altri, Cochrane, 2020', link: pm(32623724) }, OMS],
  },
  Pressoterapia: {
    testo: ['Dopo lo sport riduce l’indolenzimento, con un beneficio da minimo a moderato.', 'Non è dimostrato che faccia recuperare più in fretta. Questi studi non parlano di linfedema.'],
    fonti: [{ titolo: 'Maia F e altri, Biology of Sport, 2024', link: pm(39416507) }],
  },
  'Stimolazione magnetica': {
    testo: ['Nel mal di schiena i primi risultati sono incoraggianti, ma su 139 persone in tutto.', 'Nel dolore neuropatico l’effetto non è più dimostrato dopo il primo mese.'],
    fonti: [{ titolo: 'Diao Y e altri, Archives of Physical Medicine and Rehabilitation, 2023', link: pm(37116558) }, { titolo: 'Dana E e altri, Pain Practice, 2024', link: pm(38102884) }],
  },
};
