import type { Catalogo } from '../../src/lib/negozio';
import { richiestaAlSito } from './ambiente';
import type { Schede } from './clienti';

/**
 * Legge un file JSON pubblicato dal sito stesso (sul worker direttamente dai file, senza passare da internet).
 * Su Netlify passa da internet: se il sito è protetto da password o da login (visitor access) si
 * inoltrano le credenziali del visitatore, altrimenti la protezione risponderebbe 401.
 */
async function leggiDalSito<T>(percorso: string, richiesta?: Request): Promise<T> {
  const headers: Record<string, string> = { 'Cache-Control': 'no-cache' };
  for (const nome of ['authorization', 'cookie']) {
    const valore = richiesta?.headers.get(nome);
    if (valore) headers[nome] = valore;
  }
  const risposta = await richiestaAlSito(percorso, { headers });
  if (!risposta.ok) throw new Error(`${percorso} non disponibile (${risposta.status})`);
  return (await risposta.json()) as T;
}

/** Prezzi e disponibilità dalla versione pubblicata del sito */
export const leggiCatalogo = (richiesta?: Request) => leggiDalSito<Catalogo>('/api/catalogo.json', richiesta);

/** Documenti, consumabili e intervalli di manutenzione dei prodotti, per l'area clienti */
export const leggiSchede = (richiesta?: Request) => leggiDalSito<Schede>('/api/area-clienti.json', richiesta);
