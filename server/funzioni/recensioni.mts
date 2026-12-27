import type { Config, Context } from '../lib/tipi';
import { errore, json } from '../lib/ambiente';
import { ordineDelCliente } from '../lib/accesso-ordine';
import { emailNegozio, emailNuovaRecensione, inviaEmail } from '../lib/email';
import { archivioRecensioni, elencoRecensioni, idRecensione, leggiRecensione, prodottoValido, recensibili, vistaPubblica, type Recensione } from '../lib/recensioni';

/**
 * GET  /api/recensioni?prodotto=<id>  → recensioni pubblicate, per la scheda del prodotto
 * POST /api/recensioni?n=…&t=…        → il cliente scrive la sua (stesse credenziali della pagina dell'ordine)
 */
export default async (req: Request, context?: Context) => {
  if (req.method === 'POST') return scrivi(req, context);
  if (req.method !== 'GET') return errore('Metodo non ammesso', 405);
  const prodotto = new URL(req.url).searchParams.get('prodotto');
  if (!prodottoValido(prodotto)) return errore('Prodotto non valido');
  const recensioni = (await elencoRecensioni(prodotto)).filter((r) => r.stato === 'pubblicata');
  const media = recensioni.length ? Math.round((recensioni.reduce((s, r) => s + r.voto, 0) / recensioni.length) * 10) / 10 : null;
  return new Response(JSON.stringify({ totale: recensioni.length, media, recensioni: recensioni.slice(0, 100).map(vistaPubblica) }), {
    headers: {
      'Content-Type': 'application/json',
      // dieci minuti nella rete di Netlify: le visite alle schede non fanno partire la funzione ogni volta
      'Cache-Control': 'public, max-age=300',
      'Netlify-CDN-Cache-Control': 'public, max-age=600',
      'Netlify-Vary': 'query=prodotto',
    },
  });
};

async function scrivi(req: Request, context?: Context): Promise<Response> {
  const ordine = await ordineDelCliente(req, context);
  if (ordine instanceof Response) return ordine;
  const corpo = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const prodotto = (await recensibili(ordine)).find((p) => p.id === corpo?.prodotto);
  if (!prodotto) return errore('Puoi recensire solo i prodotti di un ordine già consegnato.', 409);
  const id = idRecensione(prodotto.id, ordine.numero);
  if (await leggiRecensione(id)) return errore('Hai già recensito questo prodotto.', 409);

  const voto = Number(corpo?.voto);
  if (!Number.isInteger(voto) || voto < 1 || voto > 5) return errore('Scegli da 1 a 5 stelle.');
  const pulito = (v: unknown, massimo: number) => (typeof v === 'string' ? v.trim().slice(0, massimo) : '');
  const nome = pulito(corpo?.nome, 60);
  const testo = pulito(corpo?.testo, 2000);
  if (!nome) return errore('Scrivi il nome da mostrare, per esempio “Maria R.”.');
  if (testo.length < 10) return errore('Scrivi almeno una frase sul prodotto.');

  const recensione: Recensione = { id, prodotto: prodotto.id, titolo: prodotto.titolo, ordine: ordine.numero, nome, voto, testo, creata: new Date().toISOString(), stato: 'in_attesa' };
  await archivioRecensioni().setJSON(id, recensione);
  await inviaEmail({ email: emailNegozio() }, emailNuovaRecensione(recensione)).catch((e) => console.error('Avviso della recensione non inviato', e));
  return json({ recensibili: await recensibili(ordine) });
}

export const config: Config = { path: '/api/recensioni' };
