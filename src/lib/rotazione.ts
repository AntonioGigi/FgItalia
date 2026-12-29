/**
 * Prodotti "in evidenza" a rotazione: ogni lunedì (ora italiana) il sito ne mostra altri, da solo, senza ripubblicare.
 * Usato in costruzione e nel browser, che corregge la scelta se dalla pubblicazione è cambiata settimana.
 */
import { oggiItaliano } from './articoli';

/** Numero progressivo della settimana: cambia il lunedì (il 5 gennaio 1970 era un lunedì) */
export const settimana = (oggi = oggiItaliano()) => Math.floor((Date.parse(oggi) / 86_400_000 - 4) / 7);

/** Posizioni da mostrare questa settimana: si va avanti di `quanti` e in fondo si ricomincia */
export function diTurno(totale: number, quanti: number, numero = settimana()): number[] {
  if (totale <= quanti) return Array.from({ length: totale }, (_, i) => i);
  return Array.from({ length: quanti }, (_, i) => (numero * quanti + i) % totale);
}

/** Alterna i gruppi (tecar, laser, Pilates…) così ogni settimana la scelta è varia */
export function alterna<T>(voci: T[], gruppo: (v: T) => string): T[] {
  const gruppi = new Map<string, T[]>();
  for (const v of voci) gruppi.set(gruppo(v), [...(gruppi.get(gruppo(v)) ?? []), v]);
  const file = [...gruppi.values()];
  return Array.from({ length: Math.max(0, ...file.map((f) => f.length)) }, (_, i) => file.flatMap((f) => f.slice(i, i + 1))).flat();
}

/** Nel browser: tiene solo le voci di turno. Il contenitore ha data-ruota="quante" */
export function ruota(contenitore: HTMLElement) {
  const quante = Number(contenitore.dataset.ruota);
  if (!quante) return;
  const voci = [...contenitore.children] as HTMLElement[];
  const scelte = diTurno(voci.length, quante).map((i) => voci[i]);
  scelte.forEach((v) => (v.hidden = false));
  contenitore.replaceChildren(...scelte);
}
