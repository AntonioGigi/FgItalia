import type { Config, Context } from '../lib/tipi';
import { timingSafeEqual } from 'node:crypto';
import { errore, json } from '../lib/ambiente';
import { bloccato, conta, ipRichiesta, MINUTI } from '../lib/limiti';
import { emailNegozio, emailRecessoCliente, emailRecessoNegozio, inviaEmail } from '../lib/email';
import { leggiOrdine, recedibile, salvaOrdine, vistaCliente, type Ordine } from '../lib/ordini';

const uguali = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Stato dell'ordine per il cliente: si accede con numero + codice del link nell'email,
 * oppure con numero + email usata per l'acquisto.
 * Con POST il cliente invia il recesso dal contratto (stesse credenziali nell'indirizzo).
 */
export default async (req: Request, context?: Context) => {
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
  if (!ordine || !autorizzato) {
    await conta(chiave, 15 * MINUTI);
    return errore('Ordine non trovato: controlla il numero e l’email.', 404);
  }
  return req.method === 'POST' ? registraRecesso(ordine, req) : json(vistaCliente(ordine));
};

/** Registra il recesso e manda subito al cliente la ricevuta con contenuto, data e ora */
async function registraRecesso(ordine: Ordine, req: Request): Promise<Response> {
  // doppio clic o pagina riaperta: il recesso c'è già, niente email doppie
  if (ordine.recesso) return json(vistaCliente(ordine));
  if (!recedibile(ordine)) return errore('Per questo ordine il recesso online non è disponibile: scrivici e ti rispondiamo subito.', 409);

  const corpo = (await req.json().catch(() => null)) as { nome?: unknown; righe?: unknown; nota?: unknown } | null;
  const nome = typeof corpo?.nome === 'string' ? corpo.nome.trim().slice(0, 120) : '';
  if (!nome) return errore('Scrivi il tuo nome e cognome.');
  const scelte = Array.isArray(corpo?.righe) ? corpo.righe : [];
  const prodotti = ordine.righe.filter((_, i) => scelte.includes(i)).map((r) => ({ titolo: r.titolo, quantita: r.quantita }));
  if (!prodotti.length) return errore('Scegli almeno un prodotto.');
  const nota = typeof corpo?.nota === 'string' ? corpo.nota.trim().slice(0, 1000) : '';

  const data = new Date().toISOString();
  ordine.recesso = { data, nome, prodotti, ...(nota && { nota }) };
  ordine.storico.push({ stato: ordine.stato, data, nota: 'Recesso dal contratto inviato' });
  await salvaOrdine(ordine);

  const [cliente, negozio] = await Promise.allSettled([
    inviaEmail({ email: ordine.cliente.email, nome }, emailRecessoCliente(ordine)),
    inviaEmail({ email: emailNegozio() }, emailRecessoNegozio(ordine), [], { email: ordine.cliente.email, nome }),
  ]);
  for (const esito of [cliente, negozio]) if (esito.status === 'rejected') console.error('Email del recesso non inviata', esito.reason);
  ordine.recesso.ricevuta = cliente.status === 'fulfilled';
  await salvaOrdine(ordine);
  return json(vistaCliente(ordine));
}

export const config: Config = { path: '/api/ordine' };
