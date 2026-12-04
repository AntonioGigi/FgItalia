import type { Prodotto } from './catalogo';

/**
 * Consumabili e accessori da abbinare a un prodotto. Se nel pannello è compilato il campo
 * "Da abbinare" vale quello; altrimenti si usano queste regole per sottocategoria.
 */
const REGOLE: Record<string, string[]> = {
  Tecarterapia: ['Creme conduttrici', 'Monouso'],
  Elettroterapia: ['Elettrodi', 'Monouso'],
  Laserterapia: ['Monouso', 'Disinfettanti'],
  Magnetoterapia: ['Monouso', 'Disinfettanti'],
  Ultrasuoni: ['Monouso', 'Disinfettanti'],
  Pressoterapia: ['Monouso', 'Disinfettanti'],
  IASTM: ['Creme e gel'],
  Fibrolisori: ['Creme e gel'],
  Maderoterapia: ['Creme e gel'],
  'Massaggio vibrante': ['Creme e gel'],
  Coppettazione: ['Creme e gel', 'Disinfettanti'],
};

export const MASSIMO_CONSIGLIATI = 4;

export function consigliatiPer(prodotto: Prodotto, tutti: Prodotto[]): Prodotto[] {
  const scelti = prodotto.data.consigliati.map((r) => tutti.find((p) => p.id === r.id)).filter((p): p is Prodotto => !!p && p.id !== prodotto.id);
  if (scelti.length) return scelti.slice(0, MASSIMO_CONSIGLIATI);
  const sottocategorie = REGOLE[prodotto.data.sottocategoria ?? ''] ?? [];
  // un prodotto per tipo a turno (es. crema conduttrice, lenzuolino, crema, guanti…), i consigliati prima
  const gruppi = sottocategorie.map((s) =>
    tutti
      .filter((p) => p.id !== prodotto.id && p.data.sottocategoria === s && p.data.disponibilita !== 'esaurito')
      .sort((a, b) => Number(b.data.in_evidenza) - Number(a.data.in_evidenza)),
  );
  const scelta: Prodotto[] = [];
  for (let i = 0; scelta.length < MASSIMO_CONSIGLIATI && gruppi.some((g) => g[i]); i++)
    for (const g of gruppi) if (g[i] && scelta.length < MASSIMO_CONSIGLIATI) scelta.push(g[i]);
  return scelta;
}
