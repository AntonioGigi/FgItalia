import type { Context } from './tipi';
import { timingSafeEqual } from 'node:crypto';
import { errore } from './ambiente';
import { bloccato, conta, ipRichiesta, MINUTI } from './limiti';
import { leggiOrdine, type Ordine } from './ordini';

const uguali = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Ordine del cliente che fa la richiesta: numero + codice del link nell'email, oppure numero + email
 * dell'acquisto (parametri n, t, e nell'indirizzo). Se i dati non tornano restituisce la risposta d'errore.
 */
export async function ordineDelCliente(req: Request, context?: Context): Promise<Ordine | Response> {
  // contro chi prova numeri d'ordine a caso: al massimo 20 ricerche fallite ogni 15 minuti per connessione
  const chiave = `ordine-ip:${ipRichiesta(req, context)}`;
  if (await bloccato(chiave, 20)) return errore('Troppe ricerche ravvicinate: riprova tra qualche minuto.', 429);
  const parametri = new URL(req.url).searchParams;
  // tollera spazi e trattini "tipografici" (–, —) che si ottengono copiando il numero da email o PDF
  const numero = (parametri.get('n') ?? '')
    .trim()
    .toUpperCase()
    .replace(/\s*[-\u2010-\u2015\u2212]\s*|\s+/g, '-');
  const token = parametri.get('t') ?? '';
  const email = (parametri.get('e') ?? '').trim().toLowerCase();

  const ordine = await leggiOrdine(numero);
  const autorizzato =
    ordine && ((token && ordine.token && uguali(token, ordine.token)) || (email && uguali(email, ordine.cliente.email.toLowerCase())));
  if (ordine && autorizzato) return ordine;
  await conta(chiave, 15 * MINUTI);
  return errore('Ordine non trovato: controlla il numero e l’email.', 404);
}
