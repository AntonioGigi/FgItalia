import type { Config, Context } from '../lib/tipi';
import { errore, json } from '../lib/ambiente';
import { ordineDelCliente } from '../lib/accesso-ordine';
import { emailNegozio, emailRecessoCliente, emailRecessoNegozio, inviaEmail } from '../lib/email';
import { recedibile, salvaOrdine, vistaCliente, type Ordine } from '../lib/ordini';
import { recensibili } from '../lib/recensioni';

/**
 * Stato dell'ordine per il cliente: si accede con numero + codice del link nell'email,
 * oppure con numero + email usata per l'acquisto.
 * Con POST il cliente invia il recesso dal contratto (stesse credenziali nell'indirizzo).
 */
export default async (req: Request, context?: Context) => {
  const ordine = await ordineDelCliente(req, context);
  if (ordine instanceof Response) return ordine;
  return req.method === 'POST' ? registraRecesso(ordine, req) : rispondi(ordine);
};

const rispondi = async (ordine: Ordine) => json({ ...vistaCliente(ordine), recensibili: await recensibili(ordine) });

/** Registra il recesso e manda subito al cliente la ricevuta con contenuto, data e ora */
async function registraRecesso(ordine: Ordine, req: Request): Promise<Response> {
  // doppio clic o pagina riaperta: il recesso c'è già, niente email doppie
  if (ordine.recesso) return rispondi(ordine);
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
  return rispondi(ordine);
}

export const config: Config = { path: '/api/ordine' };
