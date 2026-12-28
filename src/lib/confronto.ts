import type { Prodotto } from './catalogo';

export const MASSIMO_CONFRONTO = 3;

export interface Scheda {
  id: string;
  titolo: string;
  gruppo: string;
  marca: string;
  immagine: string;
  prezzo: string;
  disponibilita: string;
  pdf: string;
  prova: boolean;
  specifiche: { nome: string; valore: string }[];
}

/** Si confrontano solo le macchine con i dati tecnici compilati e con almeno un'altra dello stesso tipo */
export function daConfrontare(prodotti: Prodotto[]): Prodotto[] {
  const adatti = prodotti.filter((p) => p.data.specifiche.length > 0 && ['apparecchiature', 'pilates'].includes(p.data.categoria.id));
  const quanti = new Map<string, number>();
  for (const p of adatti) quanti.set(p.data.sottocategoria ?? '', (quanti.get(p.data.sottocategoria ?? '') ?? 0) + 1);
  return adatti.filter((p) => quanti.get(p.data.sottocategoria ?? '')! > 1);
}

/** Dagli id nell'indirizzo a quelli validi: senza doppioni, dello stesso tipo del primo, al massimo tre */
export function sceltaValida(ids: string[], schede: Pick<Scheda, 'id' | 'gruppo'>[]): string[] {
  const trovate = [...new Set(ids)].map((id) => schede.find((s) => s.id === id)).filter((s) => !!s);
  return trovate
    .filter((s) => s.gruppo === trovate[0].gruppo)
    .slice(0, MASSIMO_CONFRONTO)
    .map((s) => s.id);
}

export interface Riga {
  nome: string;
  valori: string[];
  diversi: boolean;
}

/** Una riga per ogni dato: prima quelli che hanno tutte, poi quelli che mancano a qualcuna */
export function righe(schede: Pick<Scheda, 'specifiche'>[]): Riga[] {
  const nomi = [...new Set(schede.flatMap((s) => s.specifiche.map((x) => x.nome)))];
  return nomi
    .map((nome) => {
      const valori = schede.map((s) => s.specifiche.find((x) => x.nome === nome)?.valore ?? '');
      return { nome, valori, diversi: new Set(valori).size > 1 };
    })
    .sort((a, b) => b.valori.filter(Boolean).length - a.valori.filter(Boolean).length);
}
