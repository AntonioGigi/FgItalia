/** "Quanto mi costa a seduta": conto semplice sul prezzo d'acquisto. Consumabili, corrente e manutenzione sono esclusi e lo si dice. */
export const SETTIMANE_ANNO = 46;

export interface Conto {
  /** euro, IVA compresa: chi fa prestazioni sanitarie esenti di solito non la recupera */
  prezzo: number;
  sedute: number;
  anni: number;
  /** quanto si aggiunge al prezzo della seduta quando si usa la macchina */
  inPiu?: number;
}

export function costoSeduta({ prezzo, sedute, anni, inPiu }: Conto): { aSeduta: number; totali: number; mesi?: number } | undefined {
  if (![prezzo, sedute, anni].every((n) => Number.isFinite(n) && n > 0)) return undefined;
  const totali = Math.round(sedute * SETTIMANE_ANNO * anni);
  if (totali < 1) return undefined;
  const mesi = inPiu && inPiu > 0 ? Math.max(1, Math.ceil(prezzo / inPiu / ((sedute * SETTIMANE_ANNO) / 12))) : undefined;
  return { aSeduta: prezzo / totali, totali, mesi };
}

export function durata(mesi: number): string {
  const [a, m] = [Math.floor(mesi / 12), mesi % 12];
  return [a && `${a} ${a === 1 ? 'anno' : 'anni'}`, m && `${m} ${m === 1 ? 'mese' : 'mesi'}`].filter(Boolean).join(' e ');
}
