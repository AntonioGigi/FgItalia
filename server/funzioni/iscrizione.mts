import type { Config, Context } from '../lib/tipi';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { errore, json, urlSito, variabileFacoltativa } from '../lib/ambiente';
import { aggiungiIscritto, escape, inviaEmail, pagina, pulsante } from '../lib/email';
import { ipRichiesta, ORE, superaLimite } from '../lib/limiti';

/** Il link di conferma vale 7 giorni */
const VALIDITA_MS = 7 * 24 * ORE;

const firma = (dati: string, chiave: string) => createHmac('sha256', chiave).update(`iscrizione:${dati}`).digest('base64url');

export function creaGettoneIscrizione(email: string, nome: string | undefined, chiave: string, adesso = Date.now()) {
  const dati = Buffer.from(JSON.stringify({ e: email, n: nome ?? '', t: adesso })).toString('base64url');
  return `${dati}.${firma(dati, chiave)}`;
}

export function leggiGettoneIscrizione(gettone: string, chiave: string, adesso = Date.now()): { email: string; nome?: string } | null {
  const [dati, sigillo] = gettone.split('.');
  if (!dati || !sigillo) return null;
  const atteso = Buffer.from(firma(dati, chiave));
  const ricevuto = Buffer.from(sigillo);
  if (atteso.length !== ricevuto.length || !timingSafeEqual(atteso, ricevuto)) return null;
  try {
    const { e, n, t } = JSON.parse(Buffer.from(dati, 'base64url').toString());
    if (typeof e !== 'string' || typeof t !== 'number' || adesso - t > VALIDITA_MS) return null;
    return { email: e, nome: n || undefined };
  } catch {
    return null;
  }
}

const vai = (percorso: string) => new Response(null, { status: 303, headers: { Location: `${urlSito()}${percorso}` } });

/**
 * Iscrizione agli avvisi su corsi e offerte (lista su Brevo) con doppia conferma:
 * prima arriva un'email con il link, il contatto entra nella lista solo dopo il clic.
 * Così nessuno può iscrivere l'indirizzo di un altro, come chiede il GDPR.
 */
export default async (req: Request, context?: Context) => {
  const chiave = variabileFacoltativa('SESSION_SECRET');

  // clic sul link di conferma
  if (req.method === 'GET') {
    const gettone = new URL(req.url).searchParams.get('t') ?? '';
    const dati = chiave ? leggiGettoneIscrizione(gettone, chiave) : null;
    if (!dati) return vai('/iscrizione-confermata/?esito=scaduto');
    try {
      await aggiungiIscritto(dati.email, dati.nome);
    } catch (e) {
      console.error('Iscrizione non riuscita', e);
      return vai('/iscrizione-confermata/?esito=errore');
    }
    return vai('/iscrizione-confermata/');
  }

  if (req.method !== 'POST') return errore('Metodo non consentito', 405);
  if (await superaLimite(`iscrizione-ip:${ipRichiesta(req, context)}`, 10, ORE)) return errore('Troppe iscrizioni da questa connessione: riprova più tardi.', 429);
  const dati = await req.formData().catch(() => null);
  if (!dati) return errore('Richiesta non valida');

  // campo nascosto anti-spam: le persone non lo vedono e non lo compilano
  if (dati.get('sito-web')) return json({ ok: true });

  const email = String(dati.get('email') ?? '').trim().toLowerCase();
  const nome = String(dati.get('nome') ?? '').trim().slice(0, 80) || undefined;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return errore('Indirizzo email non valido');
  if (dati.get('privacy') !== 'on') return errore('Serve il consenso per ricevere gli avvisi');

  try {
    if (!chiave) {
      // senza SESSION_SECRET non si possono firmare i link: iscrizione diretta come prima
      await aggiungiIscritto(email, nome);
      return json({ ok: true });
    }
    // al massimo 3 email di conferma al giorno per indirizzo
    if (await superaLimite(`iscrizione-email:${email}`, 3, 24 * ORE)) return json({ ok: true, conferma: true });
    const link = `${urlSito()}/api/iscrizione?t=${creaGettoneIscrizione(email, nome, chiave)}`;
    await inviaEmail(
      { email, nome },
      {
        oggetto: 'Conferma la tua iscrizione agli avvisi FGItalia',
        html: pagina(
          'Conferma la tua iscrizione',
          `<p>${nome ? `Ciao ${escape(nome)}, ` : ''}grazie per l’interesse! Clicca qui sotto per ricevere gli avvisi su nuovi corsi e offerte.</p>
${pulsante('Confermo l’iscrizione', link)}
<p style="font-size:12px;color:#6b7b87">Se non hai chiesto tu l’iscrizione, ignora questa email: senza il clic non ti scriveremo. Il link vale 7 giorni.</p>`,
        ),
      },
    );
    return json({ ok: true, conferma: true });
  } catch (e) {
    console.error('Iscrizione non riuscita', e);
    return errore('Iscrizione non riuscita, riprova più tardi', 502);
  }
};

export const config: Config = { path: '/api/iscrizione' };
