import { calcolaFinanziamento, TIPI_FINANZIAMENTO } from '../../src/lib/finanziamenti';
import { euro } from '../../src/lib/negozio';
import { sito } from '../../src/lib/sito';
import { variabile, variabileFacoltativa, urlSito } from './ambiente';
import { GIORNI_RECESSO, STATI, type Ordine } from './ordini';
import { prossimaManutenzione, type Cliente, type Dispositivo } from './clienti';
import type { Recensione } from './recensioni';
import { STATI_ASSISTENZA, TIPI_ASSISTENZA, type Preventivo, type RichiestaAssistenza } from './pratiche';

/**
 * Email inviate con Brevo (piano gratuito: 300 email al giorno).
 * Servono BREVO_API_KEY e EMAIL_MITTENTE (un indirizzo verificato su Brevo).
 */
const API = 'https://api.brevo.com/v3';

export const escape = (testo: unknown) =>
  String(testo ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

async function chiamaBrevo(percorso: string, corpo: unknown): Promise<Record<string, unknown>> {
  const risposta = await fetch(`${API}${percorso}`, {
    method: 'POST',
    headers: { 'api-key': variabile('BREVO_API_KEY'), 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(corpo),
  });
  const testo = await risposta.text();
  if (!risposta.ok) throw new Error(`Brevo ${percorso} → ${risposta.status}: ${testo}`);
  return testo ? JSON.parse(testo) : {};
}

const mittente = () => ({ name: sito.nome_breve, email: variabile('EMAIL_MITTENTE') });

export interface Messaggio {
  oggetto: string;
  html: string;
}

export interface Allegato {
  nome: string;
  /** contenuto del file in base64 */
  contenuto: string;
}

/** Più indirizzi separati da virgola (es. EMAIL_NOTIFICHE="papa@virgilio.it, commerciale@fgitalia.it") */
export const indirizzi = (testo: string) => [...new Set(testo.split(/[,;\s]+/).map((e) => e.trim()).filter(Boolean))];

export async function inviaEmail(
  destinatario: { email: string; nome?: string },
  { oggetto, html }: Messaggio,
  allegati: Allegato[] = [],
  rispondiA?: { email: string; nome?: string },
) {
  await chiamaBrevo('/smtp/email', {
    sender: mittente(),
    to: indirizzi(destinatario.email).map((email) => ({ email, ...(destinatario.nome && { name: destinatario.nome }) })),
    replyTo: rispondiA
      ? { email: rispondiA.email, ...(rispondiA.nome && { name: rispondiA.nome }) }
      : { email: sito.email || variabile('EMAIL_MITTENTE'), name: sito.nome_breve },
    subject: oggetto,
    htmlContent: html,
    ...(allegati.length && { attachment: allegati.map((a) => ({ name: a.nome, content: a.contenuto })) }),
  });
}

/** Indirizzi a cui arrivano le notifiche di ordini, messaggi, preventivi e assistenza (di default l'email del sito).
 * Se ne possono mettere più di uno, separati da virgola. */
export const emailNegozio = () => variabileFacoltativa('EMAIL_NOTIFICHE') ?? sito.email;

export async function aggiungiIscritto(email: string, nome: string | undefined) {
  const contatto = { email, listIds: [Number(variabile('BREVO_LISTA_ID'))], updateEnabled: true };
  if (!nome) return void (await chiamaBrevo('/contacts', contatto));
  try {
    await chiamaBrevo('/contacts', { ...contatto, attributes: { FIRSTNAME: nome } });
  } catch {
    // l'attributo del nome cambia fra account Brevo: se manca, salvo solo l'email
    await chiamaBrevo('/contacts', contatto);
  }
}

/** Crea e invia subito una campagna email a tutta la lista degli iscritti agli avvisi */
export async function inviaCampagna(nome: string, oggetto: string, html: string) {
  const campagna = await chiamaBrevo('/emailCampaigns', {
    name: nome,
    subject: oggetto,
    sender: mittente(),
    htmlContent: html,
    recipients: { listIds: [Number(variabile('BREVO_LISTA_ID'))] },
  });
  await chiamaBrevo(`/emailCampaigns/${campagna.id}/sendNow`, {});
}

// ——— Modelli ———

/**
 * Indirizzo del logo nelle email. Brevo scarica l'immagine al momento dell'invio e la ricopia sui suoi
 * server: deve essere raggiungibile sempre, qualunque sia il dominio del sito in quel momento. Per questo
 * si prende dal repository pubblico su GitHub (stesso file di public/), salvo LOGO_EMAIL impostata.
 */
export const logoEmail = () =>
  process.env.LOGO_EMAIL || `https://raw.githubusercontent.com/AntonioGigi/FgItalia/main/public${sito.logo || '/apple-touch-icon.png'}`;

export function pagina(titolo: string, contenuto: string): string {
  return `<!doctype html><html lang="it"><body style="margin:0;background:#f4f7fa;font-family:Arial,Helvetica,sans-serif;color:#14212b">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="padding:20px 28px;border-bottom:4px solid #e0a030"><img src="${escape(logoEmail())}" alt="${escape(sito.nome_breve)}" width="90" height="60" style="display:block;width:90px;height:60px;border:0"></td></tr>
<tr><td style="padding:28px">
<h1 style="margin:0 0 16px;font-size:22px;color:#0f2138">${escape(titolo)}</h1>
${contenuto}
</td></tr>
<tr><td style="padding:18px 28px;background:#0f2138;color:#c9d3da;font-size:12px;line-height:1.6">
${escape(sito.ragione_sociale)} · ${escape(sito.indirizzo)}, ${escape(sito.cap)} ${escape(sito.citta)} (${escape(sito.provincia)}) · P.IVA ${escape(sito.piva)}<br>
${sito.telefono ? `Tel. ${escape(sito.telefono)} · ` : ''}${escape(sito.email)} · <a href="${urlSito()}" style="color:#e0a030">${escape(urlSito().replace(/^https?:\/\//, ''))}</a>
</td></tr></table></td></tr></table></body></html>`;
}

export const pulsante = (testo: string, link: string) =>
  `<p style="margin:24px 0"><a href="${escape(link)}" style="display:inline-block;padding:12px 22px;border-radius:999px;background:#e0a030;color:#0f2138;font-weight:bold;text-decoration:none">${escape(testo)}</a></p>`;

const indirizzo = (i: Ordine['spedizione']) =>
  [i.nome, i.via, i.via2, [i.cap, i.citta, i.provincia && `(${i.provincia})`].filter(Boolean).join(' ')]
    .filter(Boolean)
    .map(escape)
    .join('<br>');

function riepilogo(o: Ordine): string {
  const righe = o.righe
    .map(
      (r) => `<tr><td style="padding:8px 0;border-bottom:1px solid #e2e8ec">${r.quantita} × ${escape(r.titolo)}</td>
<td align="right" style="padding:8px 0;border-bottom:1px solid #e2e8ec;white-space:nowrap">${euro(r.totaleCent)}</td></tr>`,
    )
    .join('');
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">${righe}
<tr><td style="padding:8px 0">Spedizione</td><td align="right">${o.totali.spedizioneCent ? euro(o.totali.spedizioneCent) : 'Gratuita'}</td></tr>
<tr><td style="padding:8px 0;font-weight:bold">Totale (IVA inclusa)</td><td align="right" style="font-weight:bold">${euro(o.totali.totaleCent)}</td></tr></table>`;
}

export const linkStato = (o: Ordine) => `${urlSito()}/ordine/?n=${encodeURIComponent(o.numero)}&t=${encodeURIComponent(o.token)}`;

export function emailConfermaCliente(o: Ordine) {
  const pagato = o.pagato
    ? 'Abbiamo ricevuto il tuo ordine e il pagamento. Ti scriveremo appena verrà spedito.'
    : 'Abbiamo ricevuto il tuo ordine: è in attesa della conferma del pagamento.';
  return {
    oggetto: `Ordine ${o.numero} ricevuto – ${sito.nome_breve}`,
    html: pagina(
      `Grazie per il tuo ordine, ${o.cliente.nome.split(' ')[0]}!`,
      `<p>${pagato}</p><p style="margin:0 0 8px"><strong>Numero ordine:</strong> ${escape(o.numero)}</p>${riepilogo(o)}
<p style="margin-top:20px"><strong>Spedizione a:</strong><br>${indirizzo(o.spedizione)}</p>
${pulsante('Segui il tuo ordine', linkStato(o))}
${o.fatturazione.partitaIva ? '' : `<p style="font-size:13px;color:#6b7b87">Se hai acquistato come consumatore puoi recedere entro ${GIORNI_RECESSO} giorni dalla consegna, dalla pagina del tuo ordine: <a href="${escape(linkStato(o))}#recesso">recedi dal contratto qui</a>. Condizioni e modulo: <a href="${urlSito()}/condizioni-di-vendita/#recesso">condizioni di vendita</a>.</p>`}
<p style="font-size:13px;color:#6b7b87">Per qualsiasi domanda rispondi a questa email${sito.whatsapp ? ` o scrivici su WhatsApp al ${escape(sito.whatsapp)}` : ''}.</p>`,
    ),
  };
}

export function emailNuovoOrdineNegozio(o: Ordine) {
  const f = o.fatturazione;
  const datiFattura = [
    f.partitaIva && `P.IVA: ${escape(f.partitaIva)}`,
    f.codiceFiscale && `Codice fiscale: ${escape(f.codiceFiscale)}`,
    f.codiceSdiPec && `SDI/PEC: ${escape(f.codiceSdiPec)}`,
  ]
    .filter(Boolean)
    .join('<br>');
  return {
    oggetto: `🛒 Nuovo ordine ${o.numero} – ${euro(o.totali.totaleCent)}${o.pagato ? '' : ' (pagamento in attesa)'}`,
    html: pagina(
      `Nuovo ordine ${o.numero}`,
      `<p><strong>${escape(o.cliente.nome)}</strong><br>${escape(o.cliente.email)}${o.cliente.telefono ? `<br>${escape(o.cliente.telefono)}` : ''}</p>
${riepilogo(o)}
<p style="margin-top:20px"><strong>Spedire a:</strong><br>${indirizzo(o.spedizione)}</p>
<p><strong>Fatturazione:</strong><br>${indirizzo(f)}${datiFattura ? `<br>${datiFattura}` : ''}</p>
${pulsante('Apri il pannello ordini', `${urlSito()}/gestione-ordini/#${encodeURIComponent(o.numero)}`)}`,
    ),
  };
}

const dataOraRoma = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeStyle: 'medium', timeZone: 'Europe/Rome' }).format(new Date(iso));

function dichiarazioneRecesso(o: Ordine): string {
  const r = o.recesso!;
  return `<div style="padding:12px 16px;background:#f4f7fa;border-radius:10px">
<p style="margin:0 0 8px"><strong>${escape(r.nome)}</strong> comunica il recesso dal contratto di vendita dei seguenti beni:</p>
<ul style="margin:0 0 8px;padding-left:20px">${r.prodotti.map((p) => `<li>${p.quantita} × ${escape(p.titolo)}</li>`).join('')}</ul>
<p style="margin:0"><strong>Ordine:</strong> ${escape(o.numero)} del ${dataOraRoma(o.creato)}<br>
<strong>Recesso inviato il:</strong> ${dataOraRoma(r.data)}<br><strong>Email:</strong> ${escape(o.cliente.email)}${r.nota ? `<br><strong>Nota:</strong> ${escape(r.nota)}` : ''}</p></div>`;
}

/** Ricevuta del recesso per il cliente: contenuto della dichiarazione, data e ora */
export function emailRecessoCliente(o: Ordine) {
  return {
    oggetto: `Ricevuta del recesso – ordine ${o.numero}`,
    html: pagina(
      'Abbiamo ricevuto il tuo recesso',
      `<p>Questa email è la ricevuta della tua comunicazione: conservala.</p>${dichiarazioneRecesso(o)}
<p style="margin-top:20px"><strong>Cosa succede ora</strong></p>
<p>Se hai già ricevuto la merce, rispediscila entro ${GIORNI_RECESSO} giorni da oggi a: ${escape(sito.ragione_sociale)}, ${escape(sito.indirizzo)}, ${escape(sito.cap)} ${escape(sito.citta)} (${escape(sito.provincia)}). Le spese di restituzione sono a tuo carico.</p>
<p>Ti rimborsiamo entro ${GIORNI_RECESSO} giorni da oggi con lo stesso metodo di pagamento; possiamo attendere di ricevere la merce o la prova che l’hai spedita.</p>
${pulsante('Vedi il tuo ordine', linkStato(o))}`,
    ),
  };
}

export function emailRecessoNegozio(o: Ordine) {
  return {
    oggetto: `↩️ Recesso dall’ordine ${o.numero} – ${o.recesso!.nome}`,
    html: pagina(
      `Recesso dall’ordine ${o.numero}`,
      `${dichiarazioneRecesso(o)}
<p style="margin-top:20px">Il rimborso va fatto entro ${GIORNI_RECESSO} giorni dal recesso, compresa la spedizione standard se il recesso è totale; puoi attendere la merce o la prova della spedizione. Se l’ordine non è ancora partito, non spedirlo.</p>
${pulsante('Apri il pannello ordini', `${urlSito()}/gestione-ordini/#${encodeURIComponent(o.numero)}`)}`,
    ),
  };
}

export function emailAggiornamentoStato(o: Ordine, nota?: string) {
  const testi: Partial<Record<Ordine['stato'], string>> = {
    in_lavorazione: 'Stiamo preparando il tuo ordine.',
    spedito: 'Il tuo ordine è stato affidato al corriere.',
    consegnato: 'Il tuo ordine risulta consegnato. Grazie per aver scelto FGItalia!',
    annullato: 'Il tuo ordine è stato annullato. Se hai già pagato riceverai il rimborso sullo stesso metodo di pagamento.',
  };
  const c = o.consegna;
  const tracking =
    o.stato === 'spedito' && (c?.corriere || c?.tracking)
      ? `<p>${c?.corriere ? `<strong>Corriere:</strong> ${escape(c.corriere)}<br>` : ''}${c?.tracking ? `<strong>Codice di tracciamento:</strong> ${escape(c.tracking)}` : ''}</p>${c?.link && /^https?:\/\//i.test(c.link) ? pulsante('Traccia la spedizione', c.link) : ''}`
      : '';
  return {
    oggetto: `Ordine ${o.numero}: ${STATI[o.stato].toLowerCase()}`,
    html: pagina(
      `Ordine ${o.numero}: ${STATI[o.stato]}`,
      `<p>${testi[o.stato] ?? `Lo stato del tuo ordine è ora: ${STATI[o.stato]}.`}</p>${nota ? `<p style="padding:12px 16px;background:#f4f7fa;border-radius:10px">${escape(nota)}</p>` : ''}${tracking}${pulsante('Vedi il tuo ordine', linkStato(o))}${
        o.stato === 'consegnato' && o.pagato ? `<p>Come ti trovi con i prodotti? La tua opinione aiuta gli altri professionisti: <a href="${escape(linkStato(o))}#recensioni" style="color:#0f2138;font-weight:bold">lascia una recensione</a>.</p>` : ''
      }`,
    ),
  };
}

export function emailNuovoCorso(corso: {
  titolo: string;
  data: string;
  orario?: string;
  luogo?: string;
  docente?: string;
  prezzo?: number;
  riassunto: string;
  immagine?: string;
}) {
  const data = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(
    new Date(`${corso.data}T12:00:00`),
  );
  const dettagli = [
    `<strong>Quando:</strong> ${escape(data)}${corso.orario ? `, ${escape(corso.orario)}` : ''}`,
    corso.luogo && `<strong>Dove:</strong> ${escape(corso.luogo)}`,
    corso.docente && `<strong>Docente:</strong> ${escape(corso.docente)}`,
    corso.prezzo && `<strong>Quota:</strong> ${euro(Math.round(corso.prezzo * 100))}`,
  ]
    .filter(Boolean)
    .join('<br>');
  return {
    oggetto: `Nuovo corso: ${corso.titolo}`,
    html: pagina(
      corso.titolo,
      `${corso.immagine ? `<img src="${urlSito()}${escape(corso.immagine)}" alt="" width="544" style="display:block;width:100%;border-radius:12px;margin-bottom:16px">` : ''}
<p>${escape(corso.riassunto)}</p><p>${dettagli}</p>${pulsante('Scopri il corso e iscriviti', `${urlSito()}/corsi/#iscrizione`)}
<p style="font-size:12px;color:#6b7b87">Ricevi questa email perché ti sei iscritto agli avvisi di ${escape(sito.nome_breve)}. <a href="{{ unsubscribe }}" style="color:#6b7b87">Non voglio più ricevere avvisi</a>.</p>`,
    ),
  };
}

export function emailPromozione(promo: { titolo: string; sconto: number; al?: string; dettagli?: string }) {
  const fino = promo.al ? ` fino al ${dataBreve(promo.al)}` : '';
  return {
    oggetto: `${promo.titolo}: -${promo.sconto}%${fino}`,
    html: pagina(
      promo.titolo,
      `<p style="font-size:28px;font-weight:800;color:#d92d20;margin:0 0 8px">-${promo.sconto}%</p>
<p>Lo sconto è già applicato ai prezzi sul sito, nel carrello e nei preventivi${escape(fino)}.</p>
${promo.dettagli ? `<p>${escape(promo.dettagli).replace(/\n/g, '<br>')}</p>` : ''}
${pulsante('Vedi i prodotti in offerta', `${urlSito()}/offerte/`)}
<p style="font-size:12px;color:#6b7b87">Ricevi questa email perché ti sei iscritto agli avvisi di ${escape(sito.nome_breve)}. <a href="{{ unsubscribe }}" style="color:#6b7b87">Non voglio più ricevere avvisi</a>.</p>`,
    ),
  };
}

// ——— Area clienti ———

const dataBreve = (iso: string) =>
  new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(iso.length === 10 ? `${iso}T12:00:00` : iso));
const nomeProprio = (nome: string) => escape(nome.trim().split(' ')[0] || nome);
const linkAccount = (sezione = '') => `${urlSito()}/account/${sezione ? `#${sezione}` : ''}`;

/** Con il link serve anche a confermare l'indirizzo; chi entra con Google non ne ha bisogno */
export function emailBenvenuto(c: Cliente, linkConferma?: string) {
  return {
    oggetto: linkConferma ? `Benvenuto in ${sito.nome_breve}: conferma la tua email` : `Benvenuto nell’area clienti ${sito.nome_breve}`,
    html: pagina(
      `Benvenuto, ${nomeProprio(c.nome)}!`,
      `${
        linkConferma
          ? `<p>Il tuo account è pronto. Manca solo un clic per confermare che questo indirizzo è tuo:</p>
${pulsante('Conferma la mia email', linkConferma)}
<p style="font-size:13px;color:#6b7b87">Il link vale 24 ore. Finché non confermi puoi comprare normalmente, ma gli ordini già fatti con questa email e le loro fatture restano nascosti, per proteggerli. <strong>Non hai creato tu questo account?</strong> Ignora questa email: chi l’ha aperto non può vedere i tuoi ordini.</p>
<p>Nell’area clienti trovi:</p>`
          : '<p>Il tuo account è attivo. Nell’area clienti trovi:</p>'
      }
<ul style="padding-left:18px;line-height:1.7">
<li>lo storico degli ordini, con lo stato della spedizione e le fatture in PDF;</li>
<li>i manuali, le schede tecniche e i certificati CE dei dispositivi che hai acquistato;</li>
<li>il riordino rapido dei materiali di consumo;</li>
<li>i preventivi in PDF da scaricare dal carrello;</li>
<li>i promemoria per la manutenzione delle apparecchiature e l’assistenza tecnica prioritaria.</li>
</ul>
<p>Salva una volta i tuoi dati di fatturazione (partita IVA, codice SDI o PEC): li useremo per ogni ordine.</p>
${linkConferma ? '' : pulsante('Vai al tuo account', linkAccount('dati'))}`,
    ),
  };
}

export function emailReimpostaPassword(c: Cliente, link: string) {
  return {
    oggetto: `Nuova password per il tuo account ${sito.nome_breve}`,
    html: pagina(
      'Imposta una nuova password',
      `<p>Ciao ${nomeProprio(c.nome)}, abbiamo ricevuto una richiesta per cambiare la password del tuo account.</p>
${pulsante('Scegli la nuova password', link)}
<p style="font-size:13px;color:#6b7b87">Il link vale un’ora e si può usare una sola volta. Se non hai chiesto tu il cambio, ignora questa email: la password resta quella di prima.</p>`,
    ),
  };
}

export function emailFatturaDisponibile(o: Ordine) {
  return {
    oggetto: `Fattura dell’ordine ${o.numero} – ${sito.nome_breve}`,
    html: pagina(
      `Fattura dell’ordine ${o.numero}`,
      `<p>Ciao ${nomeProprio(o.cliente.nome)}, in allegato trovi la copia in PDF della fattura del tuo ordine. La fattura elettronica ti arriva anche tramite il Sistema di Interscambio (SDI o PEC).</p>
<p>Puoi scaricarla quando vuoi dalla tua area clienti, accedendo con questa email.</p>
${pulsante('Vai ai tuoi ordini', linkAccount('ordini'))}`,
    ),
  };
}

const schedaRichiesta = (r: RichiestaAssistenza) =>
  `<p style="padding:12px 16px;background:#f4f7fa;border-radius:10px;line-height:1.6"><strong>Pratica:</strong> ${escape(r.numero)}<br>
<strong>Tipo:</strong> ${escape(TIPI_ASSISTENZA[r.tipo])}${r.fermo ? ' · <strong style="color:#b42318">studio fermo</strong>' : ''}<br>
${r.dispositivo ? `<strong>Dispositivo:</strong> ${escape(r.dispositivo.titolo)}${r.dispositivo.matricola ? ` (matricola ${escape(r.dispositivo.matricola)})` : ''}<br>` : ''}
<strong>Descrizione:</strong> ${escape(r.descrizione).replace(/\n/g, '<br>')}</p>`;

export function emailNuovaRichiestaNegozio(r: RichiestaAssistenza) {
  return {
    oggetto: `${r.fermo ? '🔴 PRIORITARIA – ' : '🛠️ '}Assistenza ${r.numero}: ${r.dispositivo?.titolo ?? TIPI_ASSISTENZA[r.tipo]}`,
    html: pagina(
      `Nuova richiesta di assistenza ${r.numero}`,
      `<p><strong>${escape(r.cliente.nome)}</strong> · ${escape(r.cliente.professione)}<br>${escape(r.cliente.email)}${r.cliente.telefono ? `<br>${escape(r.cliente.telefono)}` : ''}</p>
${schedaRichiesta(r)}${pulsante('Apri le richieste di assistenza', `${urlSito()}/gestione-ordini/#assistenza`)}`,
    ),
  };
}

export function emailConfermaRichiesta(r: RichiestaAssistenza) {
  return {
    oggetto: `Richiesta di assistenza ${r.numero} ricevuta`,
    html: pagina(
      'Abbiamo ricevuto la tua richiesta',
      `<p>Ciao ${nomeProprio(r.cliente.nome)}, la tua richiesta è arrivata al nostro servizio tecnico${r.fermo ? ' con <strong>priorità alta</strong>, perché ci hai segnalato che lo studio è fermo' : ''}. Ti risponderemo il prima possibile.</p>
${schedaRichiesta(r)}${pulsante('Segui la richiesta', linkAccount('assistenza'))}`,
    ),
  };
}

export function emailAggiornamentoRichiesta(r: RichiestaAssistenza, nota?: string) {
  return {
    oggetto: `Assistenza ${r.numero}: ${STATI_ASSISTENZA[r.stato].toLowerCase()}`,
    html: pagina(
      `Assistenza ${r.numero}: ${STATI_ASSISTENZA[r.stato]}`,
      `${nota ? `<p style="padding:12px 16px;background:#f4f7fa;border-radius:10px">${escape(nota).replace(/\n/g, '<br>')}</p>` : `<p>Lo stato della tua richiesta è ora: ${escape(STATI_ASSISTENZA[r.stato])}.</p>`}
${pulsante('Vedi la richiesta', linkAccount('assistenza'))}`,
    ),
  };
}

export function emailNuovoPreventivoNegozio(p: Preventivo) {
  const f = p.cliente.fatturazione;
  return {
    oggetto: `📄 Preventivo ${p.numero} scaricato da ${p.cliente.nome} – ${euro(p.totaleCent)}`,
    html: pagina(
      `Preventivo ${p.numero}`,
      `<p>Un cliente ha scaricato un preventivo dal sito: può essere il momento giusto per un contatto.</p>
<p><strong>${escape(f.ragioneSociale || p.cliente.nome)}</strong><br>${escape(p.cliente.email)}${p.cliente.telefono ? `<br>${escape(p.cliente.telefono)}` : ''}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${p.righe.map((r) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e2e8ec">${r.quantita} × ${escape(r.titolo)}</td><td align="right" style="border-bottom:1px solid #e2e8ec">${euro(r.totaleNettoCent)} + IVA</td></tr>`).join('')}
<tr><td style="padding:8px 0;font-weight:bold">Totale IVA inclusa</td><td align="right" style="font-weight:bold">${euro(p.totaleCent)}</td></tr></table>
${p.note ? `<p><strong>Note del cliente:</strong> ${escape(p.note)}</p>` : ''}`,
    ),
  };
}

/** Le rate di leasing, noleggio o prestito proposte nel preventivo */
function rateEmail(p: Preventivo) {
  const righe = (p.finanziamenti ?? []).flatMap((f) => {
    const c = calcolaFinanziamento(f, p);
    if ('errore' in c) return [];
    const { nome, ivaEsclusa } = TIPI_FINANZIAMENTO[f.tipo];
    return [`<li><strong>${nome}, ${f.mesi} mesi:</strong> ${euro(c.rataCent)}${ivaEsclusa ? ' + IVA' : ''} al mese</li>`];
  });
  return righe.length ? `<p>Puoi pagare anche a rate (simulazione indicativa, i dettagli sono nel PDF):</p><ul>${righe.join('')}</ul>` : '';
}

export function emailPreventivoCliente(p: Preventivo, messaggio?: string) {
  const intestato = p.cliente.fatturazione.ragioneSociale || p.cliente.nome;
  return {
    oggetto: `Preventivo ${p.numero} – ${sito.nome_breve}`,
    html: pagina(
      `Il tuo preventivo`,
      `<p>Gentile ${escape(intestato)},</p>
<p>${messaggio ? escape(messaggio).replace(/\n/g, '<br>') : 'come d’accordo, in allegato trovi il nostro preventivo in PDF.'}</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${p.righe.map((r) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e2e8ec">${r.quantita} × ${escape(r.titolo)}</td><td align="right" style="border-bottom:1px solid #e2e8ec;white-space:nowrap">${euro(r.totaleNettoCent)} + IVA</td></tr>`).join('')}
<tr><td style="padding:8px 0;font-weight:bold">Totale IVA inclusa</td><td align="right" style="font-weight:bold">${euro(p.totaleCent)}</td></tr></table>
${rateEmail(p)}
<p>L’offerta è valida fino al ${dataBreve(p.validoFino)}. Per confermare basta rispondere a questa email${sito.telefono ? ` o chiamarci al ${escape(sito.telefono)}` : ''}.</p>
${p.cliente.id ? pulsante('Vedi i tuoi preventivi', linkAccount('preventivi')) : ''}`,
    ),
  };
}

export function emailPromemoriaManutenzione(c: Cliente, dispositivi: Dispositivo[], oggi: string) {
  const elenco = dispositivi
    .map((d) => {
      const scadenza = prossimaManutenzione(d);
      const scaduta = scadenza < oggi;
      return `<li style="margin-bottom:6px"><strong>${escape(d.titolo)}</strong>${d.matricola ? ` (matricola ${escape(d.matricola)})` : ''}: ${scaduta ? '<strong style="color:#b42318">scaduta il' : 'in scadenza il'} ${dataBreve(scadenza)}${scaduta ? '</strong>' : ''}</li>`;
    })
    .join('');
  return {
    oggetto: `Promemoria manutenzione: ${dispositivi.length === 1 ? dispositivi[0].titolo : `${dispositivi.length} apparecchiature`}`,
    html: pagina(
      'È ora della manutenzione',
      `<p>Ciao ${nomeProprio(c.nome)}, ti ricordiamo le prossime scadenze di manutenzione e verifica delle tue apparecchiature:</p>
<ul style="padding-left:18px;line-height:1.6">${elenco}</ul>
<p>Le verifiche periodiche mantengono i dispositivi sicuri ed efficaci e sono richieste in caso di ispezione. Prenota l’intervento con un clic: ti richiamiamo noi.</p>
${pulsante('Prenota la manutenzione', linkAccount('dispositivi'))}
<p style="font-size:12px;color:#6b7b87">Ricevi questo promemoria perché l’hai attivato nella tua area clienti. Puoi disattivarlo in qualsiasi momento da “I miei dati”.</p>`,
    ),
  };
}

/** Qualche giorno prima della scadenza, una volta sola */
export function emailPromemoriaPreventivo(p: Preventivo) {
  const intestato = p.cliente.fatturazione.ragioneSociale || p.cliente.nome;
  const telefono = p.referente?.telefono || sito.telefono;
  return {
    oggetto: `Il tuo preventivo ${p.numero} scade il ${dataBreve(p.validoFino)}`,
    html: pagina(
      'Il tuo preventivo sta per scadere',
      `<p>Gentile ${escape(intestato)},</p>
<p>ti ricordiamo che i prezzi del preventivo <strong>${escape(p.numero)}</strong> sono validi fino al <strong>${dataBreve(p.validoFino)}</strong>. Lo trovi di nuovo in allegato.</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${p.righe.map((r) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e2e8ec">${r.quantita} × ${escape(r.titolo)}</td><td align="right" style="border-bottom:1px solid #e2e8ec;white-space:nowrap">${euro(r.totaleNettoCent)} + IVA</td></tr>`).join('')}
<tr><td style="padding:8px 0;font-weight:bold">Totale IVA inclusa</td><td align="right" style="font-weight:bold">${euro(p.totaleCent)}</td></tr></table>
<p>Per confermare, o se hai una domanda, rispondi a questa email${telefono ? ` o chiamaci al ${escape(telefono)}` : ''}.</p>
<p style="font-size:12px;color:#6b7b87">Se ci hai già risposto non serve fare altro. È l’unico promemoria che mandiamo per questa scadenza.</p>`,
    ),
  };
}

/** Al negozio, la mattina in cui ci sono preventivi in scadenza */
export function emailPreventiviInScadenza(voci: { p: Preventivo; esito: string }[]) {
  return {
    oggetto: `⏳ ${voci.length === 1 ? `Il preventivo ${voci[0].p.numero} sta` : `${voci.length} preventivi stanno`} per scadere`,
    html: pagina(
      'Preventivi in scadenza',
      `<p>Una telefonata adesso può fare la differenza:</p>
${voci
  .map(
    ({ p, esito }) => `<p style="padding:12px 16px;background:#f4f7fa;border-radius:10px"><strong>${escape(p.cliente.fatturazione.ragioneSociale || p.cliente.nome)}</strong> · ${euro(p.totaleCent)}<br>
${escape(p.numero)}, scade il ${dataBreve(p.validoFino)}${p.creatoDa ? ` · fatto da ${escape(p.creatoDa.nome)}` : ''}<br>
${[p.cliente.telefono && `Tel. ${escape(p.cliente.telefono)}`, escape(p.cliente.email)].filter(Boolean).join(' · ')}<br>
<em>${escape(esito)}</em></p>`,
  )
  .join('')}
<p>Se un cliente ha già detto di sì, aprilo nel pannello e premi “Segna come accettato”.</p>
${pulsante('Apri i preventivi', linkPannello())}`,
    ),
  };
}

export function emailNuovaRecensione(r: Recensione) {
  return {
    oggetto: `⭐ Nuova recensione (${r.voto} su 5) – ${r.titolo}`,
    html: pagina(
      'Nuova recensione da controllare',
      `<p><strong>${escape(r.nome)}</strong> ha dato <strong>${r.voto} su 5</strong> a ${escape(r.titolo)} (ordine ${escape(r.ordine)}):</p>
<p style="padding:12px 16px;background:#f4f7fa;border-radius:10px">${escape(r.testo).replace(/\n/g, '<br>')}</p>
<p>Comparirà sul sito quando la pubblichi dal pannello.</p>
${pulsante('Apri le recensioni', linkPannello('recensioni'))}`,
    ),
  };
}

// ——— collaboratori del pannello ———

const linkPannello = (sezione = 'preventivi') => `${urlSito()}/gestione-ordini/#${sezione}`;
const righePreventivo = (p: Preventivo) =>
  `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="font-size:14px">
${p.righe.map((r) => `<tr><td style="padding:6px 0;border-bottom:1px solid #e2e8ec">${r.quantita} × ${escape(r.titolo)}${r.sconto ? ` <strong style="color:#b45309">(−${r.sconto}%)</strong>` : ''}</td><td align="right" style="border-bottom:1px solid #e2e8ec;white-space:nowrap">${euro(r.totaleNettoCent)} + IVA</td></tr>`).join('')}
<tr><td style="padding:8px 0;font-weight:bold">Totale IVA inclusa</td><td align="right" style="font-weight:bold">${euro(p.totaleCent)}</td></tr></table>`;

export function emailInvitoCollaboratore(nome: string, link: string) {
  return {
    oggetto: `Accesso al pannello di ${sito.nome_breve}`,
    html: pagina(
      `Benvenuto nel pannello, ${nome}`,
      `<p>Sei stato aggiunto come collaboratore al pannello di ${escape(sito.nome_breve)}: potrai preparare preventivi, gestire i messaggi dal sito e le richieste di assistenza.</p>
<p>Scegli la tua password e attiva la verifica in due passaggi (ti serve un’app come Google Authenticator sul telefono).</p>
${pulsante('Attiva il tuo accesso', link)}
<p style="font-size:13px;color:#5b6b78">Il link vale 48 ore e funziona una sola volta. Se non aspettavi questa email, ignorala.</p>`,
    ),
  };
}

export function emailApprovazioneRichiesta(p: Preventivo) {
  const motivi = p.approvazione?.motivi?.length ? p.approvazione.motivi : [`sconto del ${p.approvazione?.scontoRichiesto}%`];
  return {
    oggetto: `🔔 Da approvare: preventivo ${p.numero} di ${p.creatoDa?.nome ?? 'un collaboratore'} (${motivi[0]})`,
    html: pagina(
      `Preventivo ${p.numero} da approvare`,
      `<p><strong>${escape(p.creatoDa?.nome)}</strong> ha preparato un preventivo per <strong>${escape(p.cliente.fatturazione.ragioneSociale || p.cliente.nome)}</strong> che ha bisogno della tua approvazione:</p>
<ul>${motivi.map((m) => `<li>${escape(m)}</li>`).join('')}</ul>
${righePreventivo(p)}
<p>Finché non lo approvi il collaboratore non può scaricarlo né inviarlo al cliente.</p>
${pulsante('Apri il pannello', linkPannello())}`,
    ),
  };
}

export function emailNuovoDispositivo(nome: string, quando: string, dispositivo: string, ip?: string) {
  return {
    oggetto: `🔐 ${nome} è entrato nel pannello da un dispositivo nuovo`,
    html: pagina(
      'Accesso da un dispositivo nuovo',
      `<p><strong>${escape(nome)}</strong> è entrato nel pannello da un dispositivo che non aveva mai usato.</p>
<p>Quando: ${escape(quando)}<br>Dispositivo: ${escape(dispositivo)}${ip ? `<br>Indirizzo IP: ${escape(ip)}` : ''}</p>
<p>Se è un telefono o un computer nuovo del collaboratore non devi fare nulla. Se ti sembra strano, apri il pannello → <strong>Collaboratori</strong> e premi <strong>Disattiva</strong>: esce subito.</p>
${pulsante('Apri il pannello', linkPannello('collaboratori'))}`,
    ),
  };
}

export function emailRiepilogoCollaboratori(giorno: string, voci: { ora: string; nome: string; azione: string; dettaglio?: string }[]) {
  const persone = [...new Set(voci.map((v) => v.nome))];
  return {
    oggetto: `📋 Collaboratori, riepilogo di ${giorno}: ${voci.length} attività (${persone.join(', ')})`,
    html: pagina(
      `Cosa hanno fatto i collaboratori ${giorno}`,
      `${persone
        .map(
          (n) => `<h3 style="margin:18px 0 6px">${escape(n)}</h3><ul>${voci
            .filter((v) => v.nome === n)
            .map((v) => `<li>${escape(v.ora)} – ${escape(v.azione)}${v.dettaglio ? ` <span style="color:#6b7b87">(${escape(v.dettaglio)})</span>` : ''}</li>`)
            .join('')}</ul>`,
        )
        .join('')}
${pulsante('Apri il registro attività', linkPannello('registro'))}`,
    ),
  };
}

export function emailPreventivoDaCollaboratore(p: Preventivo) {
  return {
    oggetto: `📄 ${p.creatoDa?.nome ?? 'Un collaboratore'} ha inviato il preventivo ${p.numero} – ${euro(p.totaleCent)}`,
    html: pagina(
      `Preventivo ${p.numero} inviato`,
      `<p><strong>${escape(p.creatoDa?.nome)}</strong> ha inviato un preventivo a <strong>${escape(p.cliente.fatturazione.ragioneSociale || p.cliente.nome)}</strong>${p.cliente.email ? ` (${escape(p.cliente.email)})` : ''}.</p>
${righePreventivo(p)}
${pulsante('Vedi nel pannello', linkPannello())}`,
    ),
  };
}

export function emailPreventivoApprovato(p: Preventivo) {
  return {
    oggetto: `✅ Preventivo ${p.numero} approvato`,
    html: pagina(
      `Preventivo ${p.numero} approvato`,
      `<p>Il preventivo per <strong>${escape(p.cliente.fatturazione.ragioneSociale || p.cliente.nome)}</strong> è stato approvato: ora puoi scaricarlo e inviarlo al cliente.</p>
${pulsante('Apri il pannello', linkPannello())}`,
    ),
  };
}
