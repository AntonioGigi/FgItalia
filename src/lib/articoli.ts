/**
 * Articoli programmati: chi ha una data futura è già nel sito pubblicato ma resta nascosto negli elenchi,
 * e compare da solo quel giorno senza bisogno di ripubblicare. Usato sia in costruzione sia nel browser.
 */
export const oggiItaliano = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome' }).format(d);
export const giornoISO = (d: Date) => d.toISOString().slice(0, 10);

/** Quali mostrare, dato l'elenco dal più recente al più vecchio (AAAA-MM-GG); con `quanti` solo i primi già usciti */
export function daMostrare(date: string[], oggi: string, quanti = Infinity): boolean[] {
  let n = 0;
  return date.map((d) => d <= oggi && n++ < quanti);
}

/** Toglie dall'elenco quelli troppo vecchi per comparire ancora: restano i futuri e i primi `quanti` già usciti */
export const candidati = <T extends { data: { data: Date } }>(articoli: T[], quanti: number, oggi = oggiItaliano()): T[] => {
  const usciti = articoli.filter((a) => giornoISO(a.data.data) <= oggi).length;
  return articoli.slice(0, articoli.length - usciti + quanti);
};
