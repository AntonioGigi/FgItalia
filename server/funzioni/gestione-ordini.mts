import type { Config, Context } from '../lib/tipi';
import { getStore } from '../lib/archivio';
import { errore, json, urlSito, variabile } from '../lib/ambiente';
import { creaGettone, gettoneDaRichiesta, gettoneValido, passwordCorretta } from '../lib/accesso';
import { leggiCatalogo, leggiSchede } from '../lib/catalogo';
import {
  cifraPassword,
  clienteDaEmail,
  elencoClienti,
  emailValida,
  normalizzaEmail,
  nuovoNumero,
  numeroPraticaValido,
  passwordAccettabile,
  passwordDebole,
  salvaCliente,
  verificaPassword,
  type DatiFatturazione,
} from '../lib/clienti';
import {
  TITOLARE,
  archivioCollaboratori,
  collaboratoreDaGettone,
  collaboratoreDaInvito,
  creaGettoneCollaboratore,
  elencoCollaboratori,
  idCollaboratore,
  impronta,
  improntaDispositivo,
  inattivoDaTroppo,
  leggiCollaboratore,
  motiviApprovazione,
  GIORNI_INATTIVITA,
  sospendi,
  leggiImpostazioni,
  leggiTabelle,
  leggiRegistro,
  preparaInvito,
  preventivoVisibile,
  pubblico,
  puo,
  registra,
  salvaCollaboratore,
  salvaImpostazioni,
  salvaTabelle,
  type Collaboratore,
  type ImpostazioniCollaboratori,
  type Utente,
} from '../lib/collaboratori';
import { euro } from '../../src/lib/negozio';
import { calcolaFinanziamento, pulisciFinanziamenti, pulisciTabelle, TIPI_FINANZIAMENTO } from '../../src/lib/finanziamenti';
import { pdfLetteraPrivacy, pdfPreventivo } from '../lib/documenti';
import {
  emailAggiornamentoRichiesta,
  emailAggiornamentoStato,
  emailApprovazioneRichiesta,
  emailInvitoCollaboratore,
  emailNuovoDispositivo,
  emailPreventivoApprovato,
  emailPreventivoDaCollaboratore,
  emailFatturaDisponibile,
  emailNegozio,
  emailPreventivoCliente,
  inviaEmail,
  pagina,
} from '../lib/email';
import { rispostaPdf } from '../lib/pdf';
import { nuoviCodiciRecupero, prepara, verifica, type DueFattori } from '../lib/dueFattori';
import { azzera, bloccato, conta, ipRichiesta, MINUTI, ORE, superaLimite } from '../lib/limiti';
import { archivioRecensioni, elencoRecensioni, leggiRecensione, MOTIVI_RIFIUTO, type MotivoRifiuto } from '../lib/recensioni';
import { archivioMessaggi, elencoMessaggi, idMessaggioValido, type Messaggio } from '../lib/messaggi';
import { archivioFatture, elencoOrdini, leggiOrdine, salvaOrdine, STATI, type StatoOrdine } from '../lib/ordini';
import {
  archivioPreventivi,
  creaPreventivoManuale,
  elencoPreventivi,
  elencoRichieste,
  leggiRichiesta,
  salvaRichiesta,
  STATI_ASSISTENZA,
  type Preventivo,
  type StatoAssistenza,
  type VocePreventivoManuale,
} from '../lib/pratiche';

const testo = (v: unknown, massimo = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, massimo) : undefined);
const numero = (v: unknown) => {
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.replace(',', '.')) : NaN;
  return Number.isFinite(n) ? n : NaN;
};
const leggiPreventivo = async (n: unknown) =>
  numeroPraticaValido('PV', n) ? ((await archivioPreventivi().get(n, { type: 'json' })) as Preventivo | null) : null;

/** Toglie o aggiunge il preventivo nell'area clienti di chi ha un account con quell'email */
async function collegaPreventivo(p: Preventivo, prima?: Preventivo) {
  if (prima?.cliente.id && prima.cliente.email !== p.cliente.email) {
    const vecchio = await clienteDaEmail(prima.cliente.email);
    if (vecchio) {
      vecchio.preventivi = vecchio.preventivi.filter((n) => n !== p.numero);
      await salvaCliente(vecchio);
    }
  }
  const cliente = p.cliente.email ? await clienteDaEmail(p.cliente.email) : null;
  p.cliente.id = cliente?.id ?? '';
  if (cliente && !cliente.preventivi.includes(p.numero)) {
    cliente.preventivi.push(p.numero);
    await salvaCliente(cliente);
  }
}

/** Dati del destinatario e righe dal modulo del pannello, ripuliti */
function datiPreventivo(corpo: Record<string, unknown>) {
  const c = (corpo.cliente ?? {}) as Record<string, unknown>;
  const email = normalizzaEmail(c.email);
  const fatturazione: DatiFatturazione = {};
  for (const campo of ['ragioneSociale', 'partitaIva', 'codiceFiscale', 'codiceSdi', 'pec', 'via', 'cap', 'citta', 'provincia'] as const) {
    const v = testo(c[campo], 120);
    if (v) fatturazione[campo] = campo === 'provincia' ? v.toUpperCase() : v;
  }
  const righe: VocePreventivoManuale[] = (Array.isArray(corpo.righe) ? corpo.righe : []).slice(0, 200).map((r: Record<string, unknown>) => ({
    id: typeof r.id === 'string' && /^[\w-]{1,120}$/.test(r.id) ? r.id : '',
    titolo: testo(r.titolo, 300) ?? '',
    codice: testo(r.codice, 60),
    quantita: numero(r.quantita),
    prezzo: numero(r.prezzo),
    sconto: numero(r.sconto) || 0,
  }));
  return {
    nome: testo(c.nome, 120) ?? '',
    email,
    dati: {
      cliente: { id: '', nome: testo(c.nome, 120) ?? '', email, telefono: testo(c.telefono, 40), fatturazione },
      righe,
      spedizione: numero(corpo.spedizione) || 0,
      validitaGiorni: numero(corpo.validitaGiorni) || undefined,
      note: testo(corpo.note, 2000),
      finanziamenti: pulisciFinanziamenti(corpo.finanziamenti),
    },
  };
}

/** Limite prudente per il PDF della fattura (in base64 pesa un terzo in più) */
const FATTURA_MASSIMA = 4 * 1024 * 1024;

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Verifica in due passaggi del pannello: un solo segreto, salvato cifrato nell'archivio dati */
const archivioSicurezza = () => getStore({ name: 'sicurezza', consistency: 'strong' });
const CHIAVE_2FA = 'pannello-due-fattori';
const leggi2fa = async () => (await archivioSicurezza().get(CHIAVE_2FA, { type: 'json' })) as DueFattori | null;
const salva2fa = (d: DueFattori) => archivioSicurezza().setJSON(CHIAVE_2FA, d);

const utenteCollaboratore = (c: Collaboratore): Utente => ({ ruolo: 'collaboratore', id: c.id, nome: c.nome, email: c.email });

/** Accesso di un collaboratore: email, password personale e codice dell'app (obbligatorio) */
async function accessoCollaboratore(req: Request, corpo: Record<string, unknown>, ip: string) {
  const email = normalizzaEmail(corpo.email);
  if ((await bloccato(`collab-ip:${ip}`, 5)) || (await bloccato(`collab:${email}`, 5)))
    return errore('Troppi tentativi sbagliati: per sicurezza l’accesso è bloccato per 15 minuti.', 429);
  const c = emailValida(email) ? await leggiCollaboratore(idCollaboratore(email)) : null;
  const pronto = !!c?.attivo && !!c.passwordHash && !!c.dueFattori?.attivo;
  if (!c || !pronto || !(await verificaPassword(corpo.password, c.passwordHash!))) {
    await Promise.all([conta(`collab-ip:${ip}`, 15 * MINUTI), conta(`collab:${email}`, 15 * MINUTI)]);
    await pausa(1500);
    return errore(c && !pronto && c.attivo ? 'Account non ancora attivato: usa il link dell’email di invito.' : 'Email o password errate', 401);
  }
  if (!corpo.codice) return json({ serveCodice: true });
  if (!verifica(c.dueFattori!, corpo.codice)) {
    await conta(`collab:${email}`, 15 * MINUTI);
    await pausa(1500);
    return errore('Codice non valido: controlla l’app o usa un codice di recupero.', 401);
  }
  await azzera(`collab:${email}`);
  if (inattivoDaTroppo(c)) {
    sospendi(c);
    await salvaCollaboratore(c);
    await registra(utenteCollaboratore(c), `Account sospeso: nessun accesso da più di ${GIORNI_INATTIVITA} giorni`, undefined, ip);
    return errore(`Il tuo accesso è sospeso perché non entri da più di ${GIORNI_INATTIVITA} giorni: chiedi al titolare di riattivarlo.`, 403);
  }
  c.ultimoAccesso = new Date().toISOString();
  const nuovo = ricordaDispositivo(c, corpo.dispositivo);
  await salvaCollaboratore(c);
  await registra(utenteCollaboratore(c), nuovo ? 'Accesso al pannello da un dispositivo nuovo' : 'Accesso al pannello', nuovo ? descriviDispositivo(req) : undefined, ip);
  if (nuovo)
    await inviaEmail({ email: emailNegozio() }, emailNuovoDispositivo(c.nome, adessoLeggibile(), descriviDispositivo(req), ip)).catch((e) =>
      console.error('Avviso di nuovo dispositivo non inviato', e),
    );
  return json({ gettone: creaGettoneCollaboratore(c), ruolo: 'collaboratore', nome: c.nome });
}

/** true se il dispositivo è nuovo per un collaboratore che era già entrato da altri */
function ricordaDispositivo(c: Collaboratore, id: unknown): boolean {
  const impronta = improntaDispositivo(id);
  if (!impronta) return false;
  const noti = c.dispositivi ?? [];
  if (noti.includes(impronta)) return false;
  c.dispositivi = [...noti, impronta].slice(-10);
  return noti.length > 0;
}

function descriviDispositivo(req: Request): string {
  const ua = req.headers.get('user-agent') ?? '';
  const sistema = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'sconosciuto';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'browser sconosciuto';
  return `${browser} su ${sistema}`;
}

const adessoLeggibile = () =>
  new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Europe/Rome' }).format(new Date());

/** Attivazione dall'email di invito: scelta della password, poi verifica in due passaggi */
async function gestisciInvito(corpo: Record<string, unknown>, ip: string) {
  if (await superaLimite(`invito-ip:${ip}`, 20, 15 * MINUTI)) return errore('Troppi tentativi: riprova tra qualche minuto.', 429);
  const c = await collaboratoreDaInvito(corpo.invito);
  if (!c) return errore('Il link di invito è scaduto o è già stato usato: chiedi al titolare di mandartene uno nuovo.', 400);
  switch (corpo.azione) {
    case 'invito-leggi':
      return json({ nome: c.nome, email: c.email });
    case 'invito-password': {
      if (!passwordAccettabile(corpo.password)) return errore('La password deve avere almeno 8 caratteri.');
      const debole = passwordDebole(corpo.password, c.email);
      if (debole) return errore(debole);
      c.passwordHash = await cifraPassword(corpo.password);
      const p = await prepara(`pannello ${c.email}`);
      c.dueFattori = p.dati;
      await salvaCollaboratore(c);
      return json({ qr: p.qr, chiave: p.chiaveManuale, link: p.link });
    }
    case 'invito-attiva': {
      if (!c.passwordHash || !c.dueFattori) return errore('Prima scegli la password.');
      if (!verifica(c.dueFattori, corpo.codice)) return errore('Il codice non corrisponde: controlla che l’ora del telefono sia giusta e riprova.');
      const { codici, impronte } = nuoviCodiciRecupero();
      c.dueFattori.attivo = true;
      c.dueFattori.recupero = impronte;
      delete c.invito;
      c.ultimoAccesso = new Date().toISOString();
      ricordaDispositivo(c, corpo.dispositivo);
      await salvaCollaboratore(c);
      await registra(utenteCollaboratore(c), 'Accesso attivato (password e verifica in due passaggi)', undefined, ip);
      return json({ gettone: creaGettoneCollaboratore(c), ruolo: 'collaboratore', nome: c.nome, codici });
    }
    default:
      return errore('Azione sconosciuta');
  }
}

/** Prezzi di listino del sito (IVA esclusa) per controllare gli sconti dei collaboratori */
async function listinoSito(req: Request): Promise<Record<string, number | null | undefined>> {
  const catalogo = await leggiCatalogo(req).catch(() => null);
  return Object.fromEntries(Object.entries(catalogo?.prodotti ?? {}).map(([id, p]) => [id, p.prezzo]));
}

/** Pannello ordini di FGItalia: accesso, elenco, dettaglio e cambio di stato */
export default async (req: Request, context?: Context) => {
  if (req.method !== 'POST') return errore('Metodo non consentito', 405);
  const password = variabile('ADMIN_PASSWORD');
  const ip = ipRichiesta(req, context);

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return errore('Richiesta non valida');
  }

  if (corpo.azione === 'accedi' && corpo.email) return accessoCollaboratore(req, corpo, ip);
  if (typeof corpo.azione === 'string' && corpo.azione.startsWith('invito-')) return gestisciInvito(corpo, ip);

  if (corpo.azione === 'accedi') {
    // 5 errori per connessione ogni 15 minuti, 30 in tutto ogni ora (anche da connessioni diverse)
    if (await bloccato(`admin-ip:${ip}`, 5))
      return errore('Troppi tentativi con la password sbagliata: per sicurezza l’accesso è bloccato per 15 minuti. Intanto controlla la password su Cloudflare (variabile ADMIN_PASSWORD).', 429);
    if (await bloccato('admin-tutti', 30))
      return errore('Troppi tentativi con la password sbagliata da più connessioni: per sicurezza l’accesso è bloccato per un’ora.', 429);
    if (!passwordCorretta(corpo.password, password)) {
      await Promise.all([conta(`admin-ip:${ip}`, 15 * MINUTI), conta('admin-tutti', ORE)]);
      await pausa(1500); // rallenta i tentativi a caso
      return errore('Password errata', 401);
    }
    await azzera(`admin-ip:${ip}`);
    const dueFattori = await leggi2fa();
    if (dueFattori?.attivo) {
      if (!corpo.codice) return json({ serveCodice: true });
      if (await bloccato('admin-codice', 5)) return errore('Troppi codici sbagliati: riprova tra 15 minuti.', 429);
      if (!verifica(dueFattori, corpo.codice)) {
        await conta('admin-codice', 15 * MINUTI);
        await pausa(1500);
        return errore('Codice non valido: controlla l’app o usa un codice di recupero.', 401);
      }
      await salva2fa(dueFattori);
      await azzera('admin-codice');
    }
    await registra(TITOLARE, 'Accesso al pannello', undefined, ip);
    return json({ gettone: creaGettone(password), ruolo: 'admin', nome: TITOLARE.nome });
  }

  // chi sta usando il pannello: il titolare (password del pannello) o un collaboratore
  const gettone = gettoneDaRichiesta(req);
  let utente: Utente;
  if (gettoneValido(gettone, password)) utente = TITOLARE;
  else {
    const c = await collaboratoreDaGettone(gettone);
    if (!c) return errore('Accesso scaduto: inserisci di nuovo la password', 401);
    utente = utenteCollaboratore(c);
  }
  const azione = String(corpo.azione);
  // i permessi si controllano qui, sul server: nascondere i pulsanti non basterebbe
  if (!puo(utente, azione)) return errore('Questa funzione è riservata al titolare.', 403);
  const traccia = (cosa: string, dettaglio?: string) => registra(utente, cosa, dettaglio, ip).catch((e) => console.error('Registro attività non aggiornato', e));
  const ora = () => new Date().toISOString();

  switch (azione) {
    case 'chi-sono': {
      const imp = await leggiImpostazioni();
      const io = utente.ruolo === 'collaboratore' ? await leggiCollaboratore(utente.id) : null;
      return json({ ruolo: utente.ruolo, nome: utente.nome, scontoMassimo: io?.scontoMassimo ?? imp.scontoMassimo, sogliaImporto: imp.sogliaImporto, vociLibereMassimo: imp.vociLibereMassimo });
    }

    case 'sicurezza-stato': {
      const d = await leggi2fa();
      return json({ attiva: !!d?.attivo, codiciRimasti: d?.attivo ? d.recupero.length : 0 });
    }

    case 'sicurezza-prepara': {
      if ((await leggi2fa())?.attivo) return errore('La verifica in due passaggi è già attiva.');
      const p = await prepara('pannello ordini');
      await salva2fa(p.dati);
      return json({ qr: p.qr, chiave: p.chiaveManuale, link: p.link });
    }

    case 'sicurezza-attiva': {
      const d = await leggi2fa();
      if (!d || d.attivo) return errore('Prima genera il codice QR.');
      if (!verifica(d, corpo.codice)) return errore('Il codice non corrisponde: controlla che l’ora del telefono sia giusta e riprova.');
      const { codici, impronte } = nuoviCodiciRecupero();
      d.attivo = true;
      d.recupero = impronte;
      await salva2fa(d);
      await traccia('Verifica in due passaggi del titolare attivata');
      return json({ attiva: true, codici });
    }

    case 'sicurezza-disattiva':
    case 'sicurezza-nuovi-codici': {
      const d = await leggi2fa();
      if (!d?.attivo) return errore('La verifica in due passaggi non è attiva.');
      if (await bloccato('admin-codice', 5)) return errore('Troppi codici sbagliati: riprova tra 15 minuti.', 429);
      if (!verifica(d, corpo.codice)) {
        await conta('admin-codice', 15 * MINUTI);
        return errore('Codice non valido.', 403);
      }
      if (corpo.azione === 'sicurezza-disattiva') {
        await archivioSicurezza().delete(CHIAVE_2FA);
        await traccia('Verifica in due passaggi del titolare disattivata');
        return json({ attiva: false });
      }
      const { codici, impronte } = nuoviCodiciRecupero();
      d.recupero = impronte;
      await salva2fa(d);
      return json({ attiva: true, codici });
    }

    case 'elenco':
      return json(await elencoOrdini());

    case 'aggiorna': {
      const ordine = await leggiOrdine(String(corpo.numero));
      if (!ordine) return errore('Ordine non trovato', 404);
      const stato = corpo.stato as StatoOrdine;
      if (!(stato in STATI)) return errore('Stato non valido');
      const nota = testo(corpo.nota, 500);

      ordine.stato = stato;
      if (stato === 'spedito') {
        const link = testo(corpo.link, 500);
        ordine.consegna = {
          corriere: testo(corpo.corriere, 500),
          tracking: testo(corpo.tracking, 500),
          link: link && /^https?:\/\//i.test(link) ? link : undefined,
        };
      }
      ordine.storico.push({ stato, data: new Date().toISOString(), ...(nota && { nota }) });
      await salvaOrdine(ordine);
      await traccia(`Ordine ${ordine.numero}: ${STATI[stato]}`, nota);

      let emailInviata = false;
      if (corpo.avvisaCliente !== false && ordine.cliente.email) {
        try {
          await inviaEmail({ email: ordine.cliente.email, nome: ordine.cliente.nome }, emailAggiornamentoStato(ordine, nota));
          emailInviata = true;
        } catch (e) {
          console.error('Email al cliente non inviata', e);
        }
      }
      return json({ ordine, emailInviata });
    }

    case 'carica-fattura': {
      const ordine = await leggiOrdine(String(corpo.numero));
      if (!ordine) return errore('Ordine non trovato', 404);
      const byte = typeof corpo.contenuto === 'string' ? Buffer.from(corpo.contenuto, 'base64') : Buffer.alloc(0);
      if (byte.subarray(0, 5).toString('latin1') !== '%PDF-') return errore('Il file deve essere un PDF.');
      if (byte.length > FATTURA_MASSIMA) return errore('Il PDF è troppo grande (massimo 4 MB).');
      const nome = (typeof corpo.nome === 'string' && corpo.nome.trim() ? corpo.nome.trim() : `Fattura-${ordine.numero}.pdf`)
        .replace(/[^\w.\- ]/g, '_')
        .slice(0, 100);
      await archivioFatture().set(ordine.numero, byte.buffer.slice(byte.byteOffset, byte.byteOffset + byte.length) as ArrayBuffer);
      ordine.fattura = { nome: /\.pdf$/i.test(nome) ? nome : `${nome}.pdf`, caricata: new Date().toISOString() };
      await salvaOrdine(ordine);
      await traccia(`Ordine ${ordine.numero}: fattura caricata`, ordine.fattura.nome);

      let emailInviata = false;
      if (corpo.avvisaCliente !== false && ordine.cliente.email) {
        try {
          await inviaEmail({ email: ordine.cliente.email, nome: ordine.cliente.nome }, emailFatturaDisponibile(ordine), [
            { nome: ordine.fattura.nome, contenuto: byte.toString('base64') },
          ]);
          emailInviata = true;
        } catch (e) {
          console.error('Email con la fattura non inviata', e);
        }
      }
      return json({ ordine, emailInviata });
    }

    case 'togli-fattura': {
      const ordine = await leggiOrdine(String(corpo.numero));
      if (!ordine) return errore('Ordine non trovato', 404);
      await archivioFatture().delete(ordine.numero);
      delete ordine.fattura;
      await salvaOrdine(ordine);
      await traccia(`Ordine ${ordine.numero}: fattura tolta`);
      return json({ ordine });
    }

    case 'prova-email': {
      // per controllare la configurazione di Brevo: manda un'email di prova e riporta l'errore esatto
      const destinatario = emailNegozio();
      try {
        await inviaEmail(
          { email: destinatario },
          { oggetto: 'Prova email dal sito', html: pagina('Prova email dal sito', '<p>Se leggi questa email, l’invio dal sito funziona.</p>') },
        );
        return json({ inviata: true, destinatario });
      } catch (e) {
        return json({ inviata: false, destinatario, errore: e instanceof Error ? e.message : String(e) });
      }
    }

    case 'assistenza-elenco':
      return json(await elencoRichieste());

    case 'assistenza-aggiorna': {
      const richiesta = await leggiRichiesta(String(corpo.numero));
      if (!richiesta) return errore('Richiesta non trovata', 404);
      const stato = corpo.stato as StatoAssistenza;
      if (!(stato in STATI_ASSISTENZA)) return errore('Stato non valido');
      const nota = typeof corpo.nota === 'string' && corpo.nota.trim() ? corpo.nota.trim().slice(0, 3000) : undefined;
      const adesso = new Date().toISOString();
      richiesta.stato = stato;
      richiesta.aggiornato = adesso;
      richiesta.storico.push({ stato, data: adesso, autore: 'fgitalia', ...(nota && { nota }) });
      await salvaRichiesta(richiesta);
      await traccia(`Assistenza ${richiesta.numero}: ${STATI_ASSISTENZA[stato]}`, nota);

      let emailInviata = false;
      if (corpo.avvisaCliente !== false) {
        try {
          await inviaEmail({ email: richiesta.cliente.email, nome: richiesta.cliente.nome }, emailAggiornamentoRichiesta(richiesta, nota));
          emailInviata = true;
        } catch (e) {
          console.error('Email al cliente non inviata', e);
        }
      }
      return json({ richiesta, emailInviata });
    }

    // ——— copia di sicurezza di tutti i dati, da scaricare ———

    case 'copia-sicurezza': {
      const [ordini, clienti, preventivi, assistenza, messaggi, collaboratori, registro, coefficienti, recensioni] = await Promise.all([
        elencoOrdini(),
        elencoClienti(),
        elencoPreventivi(),
        elencoRichieste(),
        elencoMessaggi(),
        elencoCollaboratori(),
        leggiRegistro(5000),
        leggiTabelle(),
        elencoRecensioni(),
      ]);
      await traccia('Copia di sicurezza scaricata');
      return json({
        collaboratori: collaboratori.map(pubblico),
        registro,
        creata: new Date().toISOString(),
        sito: 'FGItalia',
        // niente password né segreti della verifica in due passaggi: non servono per ripristinare i dati
        clienti: clienti.map(({ passwordHash: _p, dueFattori, ...c }) => ({ ...c, dueFattoriAttiva: !!dueFattori?.attivo })),
        ordini,
        preventivi,
        assistenza,
        messaggi,
        coefficienti,
        recensioni,
      });
    }

    // ——— messaggi dai moduli del sito ———

    case 'messaggi-elenco':
      return json(await elencoMessaggi());

    case 'messaggio-aggiorna': {
      if (!idMessaggioValido(corpo.id)) return errore('Messaggio non trovato', 404);
      const m = (await archivioMessaggi().get(corpo.id, { type: 'json' })) as Messaggio | null;
      if (!m) return errore('Messaggio non trovato', 404);
      if (typeof corpo.letto === 'boolean') m.letto = corpo.letto;
      if (typeof corpo.archiviato === 'boolean') m.archiviato = corpo.archiviato;
      await archivioMessaggi().setJSON(m.id, m);
      await traccia(`Messaggio di ${m.nome}: ${m.archiviato ? 'archiviato' : m.letto ? 'segnato come letto' : 'segnato come da leggere'}`);
      return json(m);
    }

    // ——— recensioni (solo titolare) ———

    case 'recensioni-elenco':
      return json(await elencoRecensioni());

    case 'recensione-aggiorna': {
      const r = await leggiRecensione(corpo.id);
      if (!r) return errore('Recensione non trovata', 404);
      if (corpo.stato === 'pubblicata') {
        r.stato = 'pubblicata';
        delete r.motivo;
      } else if (corpo.stato === 'rifiutata') {
        if (!Object.hasOwn(MOTIVI_RIFIUTO, String(corpo.motivo))) return errore('Scegli il motivo del rifiuto.');
        r.stato = 'rifiutata';
        r.motivo = corpo.motivo as MotivoRifiuto;
      }
      if (typeof corpo.risposta === 'string') {
        const risposta = testo(corpo.risposta, 1000);
        if (risposta) r.risposta = { testo: risposta, data: ora() };
        else delete r.risposta;
      }
      await archivioRecensioni().setJSON(r.id, r);
      await traccia(`Recensione di ${r.titolo}: ${corpo.stato ? r.stato : 'risposta aggiornata'}`, r.motivo && MOTIVI_RIFIUTO[r.motivo]);
      return json(r);
    }

    case 'recensione-elimina': {
      const r = await leggiRecensione(corpo.id);
      if (!r) return errore('Recensione non trovata', 404);
      await archivioRecensioni().delete(r.id);
      await traccia(`Recensione di ${r.titolo} eliminata`, `${r.voto} su 5`);
      return json({ eliminata: r.id });
    }

    // ——— preventivi fatti dal pannello ———

    case 'preventivi-elenco':
      return json(
        (await elencoPreventivi())
          .filter((p) => preventivoVisibile(utente, p))
          .map((p) => ({
            numero: p.numero,
            creato: p.creato,
            validoFino: p.validoFino,
            cliente: { nome: p.cliente.nome, email: p.cliente.email, ragioneSociale: p.cliente.fatturazione.ragioneSociale, conAccount: !!p.cliente.id },
            righe: p.righe.length,
            totaleCent: p.totaleCent,
            autore: p.autore ?? 'cliente',
            creatoDa: p.creatoDa?.nome,
            stato: p.stato,
            scontoRichiesto: p.approvazione?.scontoRichiesto,
            accettato: p.accettato,
          })),
      );

    case 'preventivo-leggi': {
      const p = await leggiPreventivo(corpo.numero);
      return p && preventivoVisibile(utente, p) ? json(p) : errore('Preventivo non trovato', 404);
    }

    case 'preventivo-strumenti': {
      // prodotti del catalogo e clienti registrati, per compilare il preventivo più in fretta
      const [catalogo, schede, clienti, tabelle] = await Promise.all([
        leggiCatalogo(req).catch(() => null),
        leggiSchede(req).catch(() => ({}) as Awaited<ReturnType<typeof leggiSchede>>),
        elencoClienti().catch(() => []),
        leggiTabelle(),
      ]);
      return json({
        tabelle,
        prodotti: Object.entries(catalogo?.prodotti ?? {})
          .map(([id, p]) => ({ id, titolo: p.titolo, prezzo: p.prezzo ?? null, codice: schede[id]?.codice ?? null, tipo: schede[id]?.tipo }))
          .sort((a, b) => a.titolo.localeCompare(b.titolo, 'it')),
        clienti: clienti
          .map((c) => ({ nome: c.nome, email: c.email, telefono: c.telefono, fatturazione: c.fatturazione }))
          .sort((a, b) => a.nome.localeCompare(b.nome, 'it')),
      });
    }

    case 'preventivo-salva': {
      const { nome, email, dati } = datiPreventivo(corpo);
      if (!nome) return errore('Scrivi il nome del destinatario.');
      if (email && !emailValida(email)) return errore('L’email del destinatario non è valida.');
      if (dati.righe.some((r) => r.titolo && (!(r.quantita > 0) || !(r.prezzo >= 0))))
        return errore('Controlla quantità e prezzi: devono essere numeri (es. 2 e 129,90).');
      const prima = corpo.numero ? await leggiPreventivo(corpo.numero) : null;
      if (corpo.numero && (!prima || !preventivoVisibile(utente, prima))) return errore('Preventivo non trovato', 404);
      if (prima?.stato === 'annullato' && utente.ruolo !== 'admin') return errore('Questo preventivo è stato annullato: creane uno nuovo.');
      const p = creaPreventivoManuale(prima?.numero ?? nuovoNumero('PV'), dati, new Date(), prima?.creato);
      if (!p) return errore('Aggiungi almeno un prodotto con descrizione, quantità e prezzo.');
      for (const [i, f] of (p.finanziamenti ?? []).entries()) {
        const esito = calcolaFinanziamento(f, p);
        if ('errore' in esito) return errore(`Finanziamento ${i + 1} (${TIPI_FINANZIAMENTO[f.tipo].nome}): ${esito.errore}`);
      }
      if (corpo.promemoria === false) p.promemoria = false;
      if (prima?.ricordato) p.ricordato = prima.ricordato;
      if (prima?.accettato) p.accettato = prima.accettato;
      // autore, cronologia e approvazione restano anche dopo le modifiche
      const creatoDa = prima ? prima.creatoDa : utente.ruolo === 'collaboratore' ? { id: utente.id, nome: utente.nome } : undefined;
      if (creatoDa) p.creatoDa = creatoDa;
      p.storico = [...(prima?.storico ?? []), { data: ora(), chi: utente.nome, azione: prima ? 'Modificato' : 'Creato' }];

      const autore = p.creatoDa ? await leggiCollaboratore(p.creatoDa.id) : null;
      // il referente nel PDF: chi segue il cliente (resta quello di prima anche se modifica il titolare)
      const referente = prima ? prima.referente : autore ? { nome: autore.nome, email: autore.email, ...(autore.telefono && { telefono: autore.telefono }) } : undefined;
      if (referente) p.referente = referente;

      // sconto, importo o voci libere oltre i limiti dei collaboratori: serve l'approvazione del titolare
      let approvazioneRichiesta = false;
      let imp: ImpostazioniCollaboratori | undefined;
      if (p.creatoDa) {
        imp = await leggiImpostazioni();
        const { sconto, motivi } = motiviApprovazione(p, await listinoSito(req), imp, autore?.scontoMassimo ?? imp.scontoMassimo);
        if (motivi.length) {
          const giaApprovato = prima?.stato === 'approvato' && prima.approvazione?.impronta === impronta(p);
          if (utente.ruolo === 'admin' || giaApprovato) {
            // il titolare che lo modifica lo approva di fatto
            p.stato = 'approvato';
            p.approvazione = {
              scontoRichiesto: sconto,
              motivi,
              richiesta: prima?.approvazione?.richiesta ?? ora(),
              approvato: prima?.approvazione?.approvato && giaApprovato ? prima.approvazione.approvato : ora(),
              impronta: impronta(p),
            };
          } else {
            p.stato = 'da_approvare';
            p.approvazione = { scontoRichiesto: sconto, motivi, richiesta: ora() };
            p.storico.push({ data: ora(), chi: utente.nome, azione: `Chiesta approvazione: ${motivi.join('; ')}` });
            approvazioneRichiesta = true;
          }
        }
      }
      if (prima?.stato === 'annullato') p.stato = 'annullato';
      await collegaPreventivo(p, prima ?? undefined);
      await archivioPreventivi().setJSON(p.numero, p);
      await traccia(`Preventivo ${p.numero} ${prima ? 'modificato' : 'creato'}`, `${p.cliente.fatturazione.ragioneSociale || p.cliente.nome} – ${euro(p.totaleCent)}`);
      if (approvazioneRichiesta) {
        await traccia(`Preventivo ${p.numero}: chiesta approvazione`, p.approvazione?.motivi?.join('; '));
        try {
          await inviaEmail({ email: emailNegozio() }, emailApprovazioneRichiesta(p));
        } catch (e) {
          console.error('Email di approvazione non inviata', e);
        }
      }

      let emailInviata: boolean | undefined;
      if (corpo.inviaEmail === true) {
        if (p.stato === 'da_approvare') return json({ preventivo: p, approvazioneRichiesta, emailInviata: false, erroreEmail: 'Serve l’approvazione del titolare prima di inviarlo al cliente.' });
        if (p.stato === 'annullato') return json({ preventivo: p, emailInviata: false, erroreEmail: 'Il preventivo è annullato.' });
        if (!p.cliente.email) return json({ preventivo: p, emailInviata: false, erroreEmail: 'Manca l’email del destinatario.' });
        try {
          const byte = await pdfPreventivo(p, new URL(req.url).origin);
          await inviaEmail({ email: p.cliente.email, nome: p.cliente.nome }, emailPreventivoCliente(p, testo(corpo.messaggio, 2000)), [
            { nome: `Preventivo-${p.numero}.pdf`, contenuto: Buffer.from(byte).toString('base64') },
          ]);
          emailInviata = true;
          p.storico.push({ data: ora(), chi: utente.nome, azione: `Inviato a ${p.cliente.email}` });
          await archivioPreventivi().setJSON(p.numero, p);
          await traccia(`Preventivo ${p.numero} inviato al cliente`, p.cliente.email);
          // il titolare viene avvisato di ogni preventivo mandato da un collaboratore
          if (utente.ruolo === 'collaboratore' && (imp ?? (await leggiImpostazioni())).avvisi === 'subito')
            await inviaEmail({ email: emailNegozio() }, emailPreventivoDaCollaboratore(p)).catch((e) => console.error('Avviso al titolare non inviato', e));
        } catch (e) {
          console.error('Preventivo non inviato', e);
          emailInviata = false;
        }
      }
      return json({ preventivo: p, emailInviata, approvazioneRichiesta });
    }

    case 'preventivo-pdf': {
      const p = await leggiPreventivo(corpo.numero);
      if (!p || !preventivoVisibile(utente, p)) return errore('Preventivo non trovato', 404);
      if (utente.ruolo === 'collaboratore' && p.stato === 'da_approvare') return errore('Il preventivo aspetta l’approvazione del titolare.', 403);
      if (utente.ruolo === 'collaboratore' && p.stato === 'annullato') return errore('Il preventivo è annullato.', 403);
      return rispostaPdf(await pdfPreventivo(p, new URL(req.url).origin), `Preventivo-${p.numero}.pdf`);
    }

    case 'preventivo-annulla': {
      const p = await leggiPreventivo(corpo.numero);
      if (!p || !preventivoVisibile(utente, p)) return errore('Preventivo non trovato', 404);
      p.stato = 'annullato';
      p.storico = [...(p.storico ?? []), { data: ora(), chi: utente.nome, azione: 'Annullato' }];
      await archivioPreventivi().setJSON(p.numero, p);
      await traccia(`Preventivo ${p.numero} annullato`, p.cliente.fatturazione.ragioneSociale || p.cliente.nome);
      return json(p);
    }

    case 'preventivo-accettato': {
      const p = await leggiPreventivo(corpo.numero);
      if (!p || !preventivoVisibile(utente, p)) return errore('Preventivo non trovato', 404);
      if (p.stato === 'annullato' || p.stato === 'da_approvare') return errore('Questo preventivo non si può segnare come accettato.');
      if (corpo.accettato === false) delete p.accettato;
      else p.accettato = ora();
      const azione = p.accettato ? 'Accettato dal cliente' : 'Tolto da accettati';
      p.storico = [...(p.storico ?? []), { data: ora(), chi: utente.nome, azione }];
      await archivioPreventivi().setJSON(p.numero, p);
      await traccia(`Preventivo ${p.numero}: ${azione.toLowerCase()}`, `${p.cliente.fatturazione.ragioneSociale || p.cliente.nome} – ${euro(p.totaleCent)}`);
      return json(p);
    }

    case 'preventivo-approva': {
      const p = await leggiPreventivo(corpo.numero);
      if (!p) return errore('Preventivo non trovato', 404);
      if (p.stato !== 'da_approvare') return errore('Questo preventivo non aspetta un’approvazione.');
      p.stato = 'approvato';
      p.approvazione = { ...p.approvazione!, approvato: ora(), impronta: impronta(p) };
      p.storico = [...(p.storico ?? []), { data: ora(), chi: utente.nome, azione: 'Approvato' }];
      await archivioPreventivi().setJSON(p.numero, p);
      await traccia(`Preventivo ${p.numero} approvato`, `${p.approvazione.motivi?.join('; ') ?? `sconto ${p.approvazione.scontoRichiesto}%`} – ${p.creatoDa?.nome ?? ''}`);
      const autore = p.creatoDa ? await leggiCollaboratore(p.creatoDa.id) : null;
      if (autore) await inviaEmail({ email: autore.email, nome: autore.nome }, emailPreventivoApprovato(p)).catch((e) => console.error('Avviso di approvazione non inviato', e));
      return json(p);
    }

    case 'preventivo-elimina': {
      const p = await leggiPreventivo(corpo.numero);
      if (!p) return errore('Preventivo non trovato', 404);
      const cliente = p.cliente.email ? await clienteDaEmail(p.cliente.email) : null;
      if (cliente?.preventivi.includes(p.numero)) {
        cliente.preventivi = cliente.preventivi.filter((n) => n !== p.numero);
        await salvaCliente(cliente);
      }
      await archivioPreventivi().delete(p.numero);
      await traccia(`Preventivo ${p.numero} eliminato`, p.cliente.fatturazione.ragioneSociale || p.cliente.nome);
      return json({ eliminato: p.numero });
    }

    // ——— collaboratori (solo titolare) ———

    case 'collaboratori-elenco': {
      const tutti = await elencoCollaboratori();
      // chi non entra da troppo tempo viene sospeso anche se non prova ad accedere
      for (const c of tutti.filter((x) => inattivoDaTroppo(x))) {
        sospendi(c);
        await salvaCollaboratore(c);
        await registra(utenteCollaboratore(c), `Account sospeso: nessun accesso da più di ${GIORNI_INATTIVITA} giorni`);
      }
      return json({ collaboratori: tutti.map(pubblico), impostazioni: await leggiImpostazioni() });
    }

    case 'collaboratore-modifica': {
      const c = await leggiCollaboratore(corpo.id);
      if (!c) return errore('Collaboratore non trovato', 404);
      const nomeC = testo(corpo.nome, 80);
      if (nomeC) c.nome = nomeC;
      if ('telefono' in corpo) c.telefono = testo(corpo.telefono, 40);
      if ('scontoMassimo' in corpo) {
        if (corpo.scontoMassimo === null || corpo.scontoMassimo === '') delete c.scontoMassimo;
        else {
          const sc = numero(corpo.scontoMassimo);
          if (!(sc >= 0 && sc <= 100)) return errore('Lo sconto massimo va da 0 a 100.');
          c.scontoMassimo = Math.round(sc * 10) / 10;
        }
      }
      await salvaCollaboratore(c);
      await traccia(`Collaboratore modificato: ${c.nome}`, [c.telefono && `tel. ${c.telefono}`, c.scontoMassimo != null ? `sconto massimo ${c.scontoMassimo}%` : 'sconto massimo generale'].filter(Boolean).join(', '));
      return json(pubblico(c));
    }

    case 'collaboratore-trasferisci': {
      // i preventivi di chi va via passano a un altro collaboratore o al titolare
      const da = await leggiCollaboratore(corpo.id);
      if (!da) return errore('Collaboratore non trovato', 404);
      const a = corpo.a === 'admin' ? null : await leggiCollaboratore(corpo.a);
      if (corpo.a !== 'admin' && (!a || a.id === da.id)) return errore('Scegli a chi passare i preventivi.');
      let spostati = 0;
      for (const p of await elencoPreventivi()) {
        if (p.creatoDa?.id !== da.id) continue;
        if (a) {
          p.creatoDa = { id: a.id, nome: a.nome };
          p.referente = { nome: a.nome, email: a.email, ...(a.telefono && { telefono: a.telefono }) };
        } else {
          delete p.creatoDa;
          delete p.referente;
          if (p.stato === 'da_approvare') delete p.stato;
        }
        p.storico = [...(p.storico ?? []), { data: ora(), chi: utente.nome, azione: `Passato da ${da.nome} a ${a?.nome ?? 'titolare'}` }];
        await archivioPreventivi().setJSON(p.numero, p);
        spostati++;
      }
      await traccia(`Preventivi di ${da.nome} passati a ${a?.nome ?? 'titolare'}`, `${spostati} preventivi`);
      return json({ spostati });
    }

    case 'collaboratore-lettera': {
      const c = await leggiCollaboratore(corpo.id);
      if (!c) return errore('Collaboratore non trovato', 404);
      await traccia(`Lettera privacy scaricata per ${c.nome}`);
      return rispostaPdf(await pdfLetteraPrivacy(c), `Autorizzazione-privacy-${c.nome.replace(/[^\w]+/g, '-')}.pdf`);
    }

    case 'collaboratore-invita': {
      const nomeC = testo(corpo.nome, 80);
      const emailC = normalizzaEmail(corpo.email);
      const telefonoC = testo(corpo.telefono, 40);
      if (!nomeC) return errore('Scrivi il nome del collaboratore.');
      if (!emailValida(emailC)) return errore('L’email non è valida.');
      const id = idCollaboratore(emailC);
      const c: Collaboratore = (await leggiCollaboratore(id)) ?? { id, nome: nomeC, email: emailC, attivo: true, creato: ora(), versione: 0 };
      const nuovo = !c.passwordHash && !c.invito;
      c.nome = nomeC;
      if (telefonoC) c.telefono = telefonoC;
      c.attivo = true;
      delete c.inattivo;
      c.riattivato = ora();
      const link = `${urlSito()}/gestione-ordini/?invito=${encodeURIComponent(preparaInvito(c))}`;
      await salvaCollaboratore(c);
      let emailInviata = false;
      try {
        await inviaEmail({ email: c.email, nome: c.nome }, emailInvitoCollaboratore(c.nome, link));
        emailInviata = true;
      } catch (e) {
        console.error('Invito non inviato', e);
      }
      await traccia(`${nuovo ? 'Collaboratore invitato' : 'Nuovo invito inviato'}: ${c.nome}`, c.email);
      // il link torna anche al titolare: se l'email non arriva può mandarlo lui (vale 48 ore, una volta)
      return json({ collaboratore: pubblico(c), emailInviata, link });
    }

    case 'collaboratore-stato': {
      const c = await leggiCollaboratore(corpo.id);
      if (!c) return errore('Collaboratore non trovato', 404);
      c.attivo = corpo.attivo === true;
      if (c.attivo) {
        delete c.inattivo;
        c.riattivato = ora();
      }
      // qualsiasi cambio chiude le sessioni aperte
      c.versione += 1;
      await salvaCollaboratore(c);
      await traccia(`Collaboratore ${c.attivo ? 'riattivato' : 'disattivato'}: ${c.nome}`);
      return json(pubblico(c));
    }

    case 'collaboratore-elimina': {
      const c = await leggiCollaboratore(corpo.id);
      if (!c) return errore('Collaboratore non trovato', 404);
      await archivioCollaboratori().delete(c.id);
      await traccia(`Collaboratore eliminato: ${c.nome}`, c.email);
      return json({ eliminato: c.id });
    }

    case 'collaboratori-impostazioni': {
      const prima = await leggiImpostazioni();
      const sconto = 'scontoMassimo' in corpo ? numero(corpo.scontoMassimo) : prima.scontoMassimo;
      if (!(sconto >= 0 && sconto <= 100)) return errore('Lo sconto massimo va da 0 a 100.');
      // importo vuoto o 0 = nessun limite
      const limite = (v: unknown, attuale: number | null) => (v === undefined ? attuale : numero(v) > 0 ? Math.round(numero(v) * 100) / 100 : null);
      const nuove: ImpostazioniCollaboratori = {
        scontoMassimo: Math.round(sconto * 10) / 10,
        sogliaImporto: limite(corpo.sogliaImporto, prima.sogliaImporto),
        vociLibereMassimo: limite(corpo.vociLibereMassimo, prima.vociLibereMassimo),
        avvisi: corpo.avvisi === 'riepilogo' || corpo.avvisi === 'subito' ? corpo.avvisi : prima.avvisi,
      };
      await salvaImpostazioni(nuove);
      await traccia(
        'Regole dei collaboratori aggiornate',
        [
          `sconto massimo ${nuove.scontoMassimo}%`,
          nuove.sogliaImporto ? `approvazione oltre ${nuove.sogliaImporto} € + IVA` : 'nessuna soglia di importo',
          nuove.vociLibereMassimo ? `voci libere fino a ${nuove.vociLibereMassimo} €` : 'voci libere senza limite',
          nuove.avvisi === 'riepilogo' ? 'riepilogo al mattino' : 'avvisi subito',
        ].join(', '),
      );
      return json(nuove);
    }

    // ——— coefficienti di leasing, noleggio e prestito ———

    case 'coefficienti-leggi':
      return json(await leggiTabelle());

    case 'coefficienti-salva': {
      const tabelle = pulisciTabelle(corpo.tabelle);
      if (typeof tabelle === 'string') return errore(tabelle);
      await salvaTabelle(tabelle);
      await traccia('Coefficienti di finanziamento aggiornati', tabelle.map((t) => t.nome).join(', '));
      return json(tabelle);
    }

    // ——— presa in carico di messaggi e assistenza ———

    case 'prendi-in-carico': {
      const prendi = corpo.prendi !== false;
      const incaricato = prendi ? { id: utente.id, nome: utente.nome, dal: ora() } : undefined;
      if (corpo.tipo === 'messaggio') {
        if (!idMessaggioValido(corpo.id)) return errore('Messaggio non trovato', 404);
        const m = (await archivioMessaggi().get(corpo.id, { type: 'json' })) as Messaggio | null;
        if (!m) return errore('Messaggio non trovato', 404);
        if (incaricato) m.incaricato = incaricato;
        else delete m.incaricato;
        m.letto = true;
        await archivioMessaggi().setJSON(m.id, m);
        await traccia(`Messaggio di ${m.nome}: ${prendi ? 'preso in carico' : 'lasciato'}`);
        return json(m);
      }
      if (corpo.tipo === 'assistenza') {
        const r = typeof corpo.id === 'string' ? await leggiRichiesta(corpo.id) : null;
        if (!r) return errore('Richiesta non trovata', 404);
        if (incaricato) r.incaricato = incaricato;
        else delete r.incaricato;
        await salvaRichiesta(r);
        await traccia(`Assistenza ${r.numero}: ${prendi ? 'presa in carico' : 'lasciata'}`);
        return json(r);
      }
      return errore('Azione sconosciuta');
    }

    // ——— il proprio account (collaboratori) ———

    case 'mio-account': {
      if (utente.ruolo !== 'collaboratore') return errore('La password del titolare si cambia nelle impostazioni del sito (Cloudflare o Netlify).');
      const c = await leggiCollaboratore(utente.id);
      return c ? json({ nome: c.nome, email: c.email, telefono: c.telefono ?? '' }) : errore('Account non trovato', 404);
    }

    case 'mio-account-salva': {
      if (utente.ruolo !== 'collaboratore') return errore('Azione riservata ai collaboratori.');
      const c = await leggiCollaboratore(utente.id);
      if (!c) return errore('Account non trovato', 404);
      c.telefono = testo(corpo.telefono, 40);
      await salvaCollaboratore(c);
      await traccia('Telefono aggiornato', c.telefono);
      return json({ nome: c.nome, email: c.email, telefono: c.telefono ?? '' });
    }

    case 'cambia-password': {
      if (utente.ruolo !== 'collaboratore') return errore('Azione riservata ai collaboratori.');
      if (await bloccato(`cambio:${utente.id}`, 5)) return errore('Troppi tentativi sbagliati: riprova tra 15 minuti.', 429);
      const c = await leggiCollaboratore(utente.id);
      if (!c?.passwordHash || !c.dueFattori) return errore('Account non trovato', 404);
      if (!(await verificaPassword(corpo.attuale, c.passwordHash)) || !verifica(c.dueFattori, corpo.codice)) {
        await conta(`cambio:${utente.id}`, 15 * MINUTI);
        await pausa(1500);
        return errore('Password attuale o codice dell’app non corretti.', 400);
      }
      if (!passwordAccettabile(corpo.nuova)) return errore('La nuova password deve avere almeno 8 caratteri.');
      const debole = passwordDebole(corpo.nuova, c.email);
      if (debole) return errore(debole);
      c.passwordHash = await cifraPassword(corpo.nuova);
      // le altre sessioni aperte (altri dispositivi) si chiudono
      c.versione += 1;
      await salvaCollaboratore(c);
      await azzera(`cambio:${utente.id}`);
      await traccia('Password cambiata');
      return json({ gettone: creaGettoneCollaboratore(c) });
    }

    case 'registro-elenco':
      return json(await leggiRegistro());

    default:
      return errore('Azione sconosciuta');
  }
};

export const config: Config = { path: '/api/gestione-ordini' };
