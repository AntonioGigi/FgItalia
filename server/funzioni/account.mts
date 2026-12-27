import type { Config, Context } from '../lib/tipi';
import { errore, json, urlSito } from '../lib/ambiente';
import { leggiCatalogo, leggiSchede } from '../lib/catalogo';
import {
  GIORNI_CONFERMA,
  clienteDaEmail,
  clienteDaLinkConferma,
  clienteDaLinkReimposta,
  clienteDaRichiesta,
  clienteInAttesa,
  cifraPassword,
  confermaEmail,
  cookieAttesa,
  cookieAttesaFinita,
  cookieNuovoGoogleFinito,
  cookieSessione,
  cookieUscita,
  creaAttesa,
  creaLinkConferma,
  creaLinkReimposta,
  creaSessione,
  dataValida,
  eliminaCliente,
  emailValida,
  emailVerificata,
  idCliente,
  indiceOrdini,
  leggiNuovoGoogle,
  normalizzaEmail,
  nuovoNumero,
  oggiIso,
  ordiniCliente,
  passwordAccettabile,
  passwordDebole,
  salvaCliente,
  scartaDatiNonVerificati,
  sincronizzaDispositivi,
  verificaPassword,
  vistaAccount,
  type Cliente,
  type DatiFatturazione,
} from '../lib/clienti';
import {
  emailBenvenuto,
  emailConfermaRichiesta,
  emailNegozio,
  emailNuovaRichiestaNegozio,
  emailNuovoPreventivoNegozio,
  emailReimpostaPassword,
  inviaEmail,
  linkStato,
} from '../lib/email';
import { nuoviCodiciRecupero, prepara, verifica } from '../lib/dueFattori';
import { azzera, bloccato, conta, ipRichiesta, MINUTI, ORE, superaLimite } from '../lib/limiti';
import { recedibile, type Indirizzo } from '../lib/ordini';
import {
  TIPI_ASSISTENZA,
  archivioPreventivi,
  creaPreventivo,
  leggiRichiesta,
  salvaRichiesta,
  type Preventivo,
  type RichiestaAssistenza,
  type TipoAssistenza,
} from '../lib/pratiche';

const pausa = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Testo pulito e di lunghezza ragionevole, oppure undefined se vuoto */
const testo = (v: unknown, massimo = 200) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, massimo) : undefined);

/** Un'email non partita non deve far fallire l'operazione del cliente: dice solo se è partita */
async function notifica(invio: () => Promise<void>): Promise<boolean> {
  try {
    await invio();
    return true;
  } catch (e) {
    console.error('Email non inviata', e);
    return false;
  }
}

/** Manda (o rimanda) l'email di benvenuto con il link di conferma; dice se è partita */
async function mandaConferma(c: Cliente): Promise<boolean> {
  const link = `${urlSito()}/account/conferma/?t=${encodeURIComponent(creaLinkConferma(c))}`;
  const inviata = await notifica(() => inviaEmail({ email: c.email, nome: c.nome }, emailBenvenuto(c, link)));
  if (inviata) {
    c.confermaInviata = new Date().toISOString();
    await salvaCliente(c);
  }
  return inviata;
}

const conCookie = (risposta: Response, cookie: string) => {
  risposta.headers.append('Set-Cookie', cookie);
  return risposta;
};

function leggiFatturazione(v: unknown): DatiFatturazione {
  const d = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    ragioneSociale: testo(d.ragioneSociale),
    partitaIva: testo(d.partitaIva, 20)?.replace(/\s/g, '').toUpperCase(),
    codiceFiscale: testo(d.codiceFiscale, 20)?.replace(/\s/g, '').toUpperCase(),
    codiceSdi: testo(d.codiceSdi, 7)?.toUpperCase(),
    pec: testo(d.pec),
    via: testo(d.via),
    cap: testo(d.cap, 10),
    citta: testo(d.citta, 80),
    provincia: testo(d.provincia, 4)?.toUpperCase(),
  };
}

function leggiIndirizzo(v: unknown): Indirizzo {
  const d = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>;
  return {
    nome: testo(d.nome),
    via: testo(d.via),
    via2: testo(d.via2),
    cap: testo(d.cap, 10),
    citta: testo(d.citta, 80),
    provincia: testo(d.provincia, 4)?.toUpperCase(),
  };
}

function controllaFatturazione(f: DatiFatturazione): string | undefined {
  if (f.partitaIva && !/^(IT)?\d{11}$/.test(f.partitaIva)) return 'La partita IVA deve avere 11 cifre.';
  if (f.codiceFiscale && !/^([A-Z0-9]{16}|\d{11})$/.test(f.codiceFiscale)) return 'Il codice fiscale non sembra corretto.';
  if (f.codiceSdi && !/^[A-Z0-9]{6,7}$/.test(f.codiceSdi)) return 'Il codice SDI ha 7 caratteri (6 per la pubblica amministrazione).';
  if (f.pec && !emailValida(f.pec.toLowerCase())) return 'L’indirizzo PEC non sembra corretto.';
  return undefined;
}

/** Tutto quello che serve alla pagina "Il mio account" */
async function profilo(c: Cliente, req: Request) {
  const ordini = await ordiniCliente(c);
  try {
    if (sincronizzaDispositivi(c, ordini, await leggiSchede(req))) await salvaCliente(c);
  } catch (e) {
    console.error('Dispositivi non aggiornati', e);
  }
  const [preventivi, assistenza] = await Promise.all([
    Promise.all(c.preventivi.map((n) => archivioPreventivi().get(n, { type: 'json' }) as Promise<Preventivo | null>)),
    Promise.all(c.assistenza.map(leggiRichiesta)),
  ]);
  return {
    account: vistaAccount(c),
    ordini: ordini.map((o) => ({
      numero: o.numero,
      creato: o.creato,
      stato: o.stato,
      pagato: o.pagato,
      righe: o.righe,
      totali: o.totali,
      consegna: o.consegna,
      fattura: !!o.fattura,
      link: linkStato(o),
      recedibile: recedibile(o),
    })),
    preventivi: preventivi
      .filter((p): p is Preventivo => !!p && (p.autore !== 'fgitalia' || emailVerificata(c)))
      .map((p) => ({ numero: p.numero, creato: p.creato, validoFino: p.validoFino, totaleCent: p.totaleCent, righe: p.righe, daFgitalia: p.autore === 'fgitalia' }))
      .reverse(),
    assistenza: assistenza.filter((r): r is RichiestaAssistenza => !!r).reverse(),
  };
}

/**
 * Area clienti: registrazione, accesso, dati di fatturazione, dispositivi,
 * preventivi e richieste di assistenza. La sessione è un cookie firmato (HttpOnly).
 */
export default async (req: Request, context?: Context) => {
  try {
    return await gestisci(req, ipRichiesta(req, context));
  } catch (e) {
    // il dettaglio dell'errore resta nei log di Cloudflare (cercando il codice); al visitatore non si mostrano dati interni
    const codice = Math.random().toString(36).slice(2, 8).toUpperCase();
    console.error(`Area clienti: errore ${codice}`, e);
    const messaggio = e instanceof Error ? e.message : String(e);
    if (messaggio.includes('SESSION_SECRET'))
      return errore('Area clienti non ancora configurata: manca la variabile SESSION_SECRET su Cloudflare.', 500);
    return errore(`Non è stato possibile completare l’operazione. Riprova o contattaci indicando il codice ${codice}.`, 500);
  }
};

const troppiTentativi = (minuti: number) =>
  errore(`Troppi tentativi ravvicinati: per sicurezza riprova tra ${minuti} minuti o reimposta la password.`, 429);

async function gestisci(req: Request, ip: string): Promise<Response> {
  if (req.method !== 'POST') return errore('Metodo non consentito', 405);
  // contro le richieste da altri siti: solo JSON e solo dalla stessa origine
  if (!(req.headers.get('content-type') ?? '').includes('application/json')) return errore('Richiesta non valida');
  const origine = req.headers.get('origin');
  if (origine && origine !== new URL(req.url).origin && origine !== urlSito()) return errore('Origine non consentita', 403);

  let corpo: Record<string, unknown>;
  try {
    corpo = await req.json();
  } catch {
    return errore('Richiesta non valida');
  }

  switch (corpo.azione) {
    case 'registra': {
      const email = normalizzaEmail(corpo.email);
      const nome = testo(corpo.nome, 120);
      const professione = testo(corpo.professione, 80);
      if (!nome) return errore('Scrivi nome e cognome.');
      if (!emailValida(email)) return errore('L’indirizzo email non è valido.');
      if (!passwordAccettabile(corpo.password)) return errore('La password deve avere almeno 8 caratteri.');
      const debole = passwordDebole(corpo.password, email);
      if (debole) return errore(debole);
      if (!professione) return errore('Indica la tua professione.');
      if (corpo.professionista !== true) return errore('L’area clienti è riservata agli operatori del settore: conferma la dichiarazione.');
      if (await superaLimite(`registra:${ip}`, 5, ORE)) return errore('Troppe registrazioni da questa connessione: riprova più tardi.', 429);
      if (await clienteDaEmail(email)) return errore('Esiste già un account con questa email: accedi o recupera la password.', 409);

      const adesso = new Date().toISOString();
      const cliente: Cliente = {
        id: idCliente(email),
        email,
        nome,
        telefono: testo(corpo.telefono, 30),
        professione,
        dichiarazioneProfessionista: adesso,
        creato: adesso,
        passwordHash: await cifraPassword(corpo.password),
        versione: 1,
        fatturazione: {},
        spedizione: {},
        dispositivi: [],
        avvisiManutenzione: true,
        assistenza: [],
        preventivi: [],
        confermaEntro: new Date(Date.now() + GIORNI_CONFERMA * 24 * ORE).toISOString(),
      };
      await salvaCliente(cliente);
      // si entra e si compra subito; ordini precedenti e fatture compaiono dopo la conferma dell'email
      await mandaConferma(cliente);
      return conCookie(json({ nome }), cookieSessione(creaSessione(cliente)));
    }

    case 'accedi': {
      const email = normalizzaEmail(corpo.email);
      // al massimo 8 password sbagliate per account e 20 per connessione ogni 15 minuti
      if ((await bloccato(`accedi-email:${email}`, 8)) || (await bloccato(`accedi-ip:${ip}`, 20))) return troppiTentativi(15);
      const cliente = await clienteDaEmail(email);
      if (!cliente || !(await verificaPassword(corpo.password, cliente.passwordHash))) {
        await Promise.all([conta(`accedi-email:${email}`, 15 * MINUTI), conta(`accedi-ip:${ip}`, 15 * MINUTI)]);
        await pausa(1200); // rallenta i tentativi a caso
        return errore('Email o password non corrette.', 401);
      }
      await azzera(`accedi-email:${email}`);
      // con la verifica in due passaggi la password non basta: serve anche il codice dell'app
      if (cliente.dueFattori?.attivo) return conCookie(json({ serveCodice: true }), cookieAttesa(creaAttesa(cliente)));
      return conCookie(json({ nome: cliente.nome }), cookieSessione(creaSessione(cliente)));
    }

    case 'accedi-codice': {
      const cliente = await clienteInAttesa(req);
      if (!cliente?.dueFattori?.attivo) return errore('Sono passati troppi minuti: accedi di nuovo.', 401);
      if (await bloccato(`codice:${cliente.id}`, 5)) return troppiTentativi(15);
      if (!verifica(cliente.dueFattori, corpo.codice)) {
        await conta(`codice:${cliente.id}`, 15 * MINUTI);
        await pausa(800);
        return errore('Codice non valido: controlla l’app o usa un codice di recupero.', 401);
      }
      await salvaCliente(cliente); // registra il codice usato, che non vale una seconda volta
      await azzera(`codice:${cliente.id}`);
      const risposta = conCookie(json({ nome: cliente.nome }), cookieSessione(creaSessione(cliente)));
      return conCookie(risposta, cookieAttesaFinita());
    }

    case 'completa-google': {
      const nuovo = leggiNuovoGoogle(req);
      if (!nuovo) return errore('Sono passati troppi minuti: premi di nuovo “Continua con Google”.', 401);
      const professione = testo(corpo.professione, 80);
      if (!professione) return errore('Indica la tua professione.');
      if (corpo.professionista !== true) return errore('L’area clienti è riservata agli operatori del settore: conferma la dichiarazione.');
      const esistente = await clienteDaEmail(nuovo.email);
      if (esistente) return errore('Esiste già un account con questa email: accedi con password o con Google.', 409);
      const adesso = new Date().toISOString();
      const cliente: Cliente = {
        id: idCliente(nuovo.email),
        email: nuovo.email,
        nome: testo(corpo.nome, 120) ?? nuovo.nome,
        telefono: testo(corpo.telefono, 30),
        professione,
        dichiarazioneProfessionista: adesso,
        creato: adesso,
        passwordHash: '',
        google: nuovo.google,
        versione: 1,
        fatturazione: {},
        spedizione: {},
        dispositivi: [],
        avvisiManutenzione: true,
        assistenza: [],
        preventivi: [],
      };
      await confermaEmail(cliente); // l'indirizzo l'ha già verificato Google
      await notifica(() => inviaEmail({ email: cliente.email, nome: cliente.nome }, emailBenvenuto(cliente)));
      return conCookie(conCookie(json({ nome: cliente.nome }), cookieSessione(creaSessione(cliente))), cookieNuovoGoogleFinito());
    }

    case 'esci':
      return conCookie(json({ uscito: true }), cookieUscita());

    case 'password-dimenticata': {
      const email = normalizzaEmail(corpo.email);
      // niente valanghe di email: 3 link all'ora per indirizzo, 10 per connessione (la risposta resta uguale)
      const limitato = (await superaLimite(`dimenticata-email:${email}`, 3, ORE)) || (await superaLimite(`dimenticata-ip:${ip}`, 10, ORE));
      const cliente = limitato ? null : await clienteDaEmail(email);
      if (cliente) {
        const link = `${urlSito()}/account/reimposta/?t=${encodeURIComponent(creaLinkReimposta(cliente))}`;
        await notifica(() => inviaEmail({ email: cliente.email, nome: cliente.nome }, emailReimpostaPassword(cliente, link)));
      } else await pausa(400);
      // stessa risposta in ogni caso: non riveliamo quali email hanno un account
      return json({ inviata: true });
    }

    case 'reimposta': {
      if (await bloccato(`reimposta-ip:${ip}`, 10)) return troppiTentativi(60);
      const cliente = await clienteDaLinkReimposta(corpo.gettone);
      if (!cliente) {
        await conta(`reimposta-ip:${ip}`, ORE);
        return errore('Il link è scaduto o è già stato usato: chiedine uno nuovo.', 400);
      }
      if (!passwordAccettabile(corpo.password)) return errore('La password deve avere almeno 8 caratteri.');
      const debole = passwordDebole(corpo.password, cliente.email);
      if (debole) return errore(debole);
      scartaDatiNonVerificati(cliente);
      cliente.passwordHash = await cifraPassword(corpo.password);
      cliente.versione += 1;
      await confermaEmail(cliente); // il link è arrivato a quell'indirizzo: è suo
      return conCookie(json({ nome: cliente.nome }), cookieSessione(creaSessione(cliente)));
    }
  }

  if (corpo.azione === 'conferma-email') {
    if (await bloccato(`conferma-ip:${ip}`, 20)) return troppiTentativi(60);
    const cliente = await clienteDaLinkConferma(corpo.gettone);
    if (!cliente) {
      await conta(`conferma-ip:${ip}`, ORE);
      return errore('Il link è scaduto o non è valido: accedi e chiedine uno nuovo.');
    }
    // aprire il link non basta: chi conferma deve essere chi ha creato l'account, altrimenti un cliente
    // potrebbe confermare senza volerlo l'account aperto da un altro con la sua email
    const collegato = (await clienteDaRichiesta(req))?.id === cliente.id;
    if (!collegato) {
      if (corpo.password === undefined) return json({ servePassword: true });
      if (await bloccato(`accedi-email:${cliente.email}`, 8)) return troppiTentativi(15);
      if (!(await verificaPassword(corpo.password, cliente.passwordHash))) {
        await conta(`accedi-email:${cliente.email}`, 15 * MINUTI);
        await pausa(800);
        return errore('Password non corretta: è quella scelta quando hai creato l’account.', 403);
      }
    }
    if (!emailVerificata(cliente)) await confermaEmail(cliente);
    const risposta = json({ confermata: true, nome: cliente.nome });
    // con la verifica in due passaggi per entrare serve comunque il codice
    return collegato || cliente.dueFattori?.attivo ? risposta : conCookie(risposta, cookieSessione(creaSessione(cliente)));
  }

  // ——— da qui serve l'accesso ———
  const cliente = await clienteDaRichiesta(req);
  if (!cliente) return conCookie(errore('Accedi per continuare.', 401), cookieUscita());

  switch (corpo.azione) {
    case 'profilo':
      return json(await profilo(cliente, req));

    case 'invia-conferma': {
      if (emailVerificata(cliente)) return json({ giaConfermata: true });
      if (await superaLimite(`invia-conferma:${cliente.id}`, 3, ORE)) return errore('Ti abbiamo già scritto più volte: controlla anche lo spam e riprova fra un’ora.', 429);
      if (!(await mandaConferma(cliente))) return errore('Non è stato possibile inviare l’email: riprova fra poco o scrivici.', 502);
      return json({ inviata: true });
    }

    case 'salva-dati': {
      const nome = testo(corpo.nome, 120);
      if (!nome) return errore('Scrivi nome e cognome.');
      const fatturazione = leggiFatturazione(corpo.fatturazione);
      const problema = controllaFatturazione(fatturazione);
      if (problema) return errore(problema);
      cliente.nome = nome;
      cliente.telefono = testo(corpo.telefono, 30);
      cliente.professione = testo(corpo.professione, 80) ?? cliente.professione;
      // con una nuova partita IVA si ricrea il cliente Stripe, che la tiene salvata
      if (fatturazione.partitaIva !== cliente.fatturazione.partitaIva) delete cliente.stripe;
      cliente.fatturazione = fatturazione;
      cliente.spedizione = leggiIndirizzo(corpo.spedizione);
      cliente.avvisiManutenzione = corpo.avvisiManutenzione !== false;
      await salvaCliente(cliente);
      return json({ account: vistaAccount(cliente) });
    }

    case 'cambia-password': {
      if (await bloccato(`conferma:${cliente.id}`, 5)) return troppiTentativi(15);
      // chi si è registrato con Google non ha ancora una password: può sceglierne una senza quella attuale
      if (cliente.passwordHash && !(await verificaPassword(corpo.attuale, cliente.passwordHash))) {
        await conta(`conferma:${cliente.id}`, 15 * MINUTI);
        await pausa(800);
        return errore('La password attuale non è corretta.', 403);
      }
      if (!passwordAccettabile(corpo.nuova)) return errore('La nuova password deve avere almeno 8 caratteri.');
      const debole = passwordDebole(corpo.nuova, cliente.email);
      if (debole) return errore(debole);
      cliente.passwordHash = await cifraPassword(corpo.nuova);
      cliente.versione += 1; // esce dagli altri dispositivi
      await salvaCliente(cliente);
      return conCookie(json({ cambiata: true }), cookieSessione(creaSessione(cliente)));
    }

    case 'elimina-account': {
      if (await bloccato(`conferma:${cliente.id}`, 5)) return troppiTentativi(15);
      const confermato = cliente.passwordHash
        ? await verificaPassword(corpo.password, cliente.passwordHash)
        : cliente.dueFattori?.attivo
          ? verifica(cliente.dueFattori, corpo.codice)
          : String(corpo.conferma ?? '').trim().toUpperCase() === 'ELIMINA';
      if (!confermato) {
        await conta(`conferma:${cliente.id}`, 15 * MINUTI);
        await pausa(800);
        return errore(cliente.passwordHash ? 'La password non è corretta.' : 'Conferma non valida.', 403);
      }
      // gli ordini restano archiviati per gli obblighi fiscali; si cancellano account e collegamenti
      await eliminaCliente(cliente);
      await indiceOrdini().delete(cliente.id);
      return conCookie(json({ eliminato: true }), cookieUscita());
    }

    case 'due-fattori-prepara': {
      if (cliente.dueFattori?.attivo) return errore('La verifica in due passaggi è già attiva.');
      if (!emailVerificata(cliente)) return errore('Prima conferma la tua email con il link che ti abbiamo mandato.', 403);
      const preparazione = await prepara(cliente.email);
      cliente.dueFattori = preparazione.dati;
      await salvaCliente(cliente);
      return json({ qr: preparazione.qr, chiave: preparazione.chiaveManuale, link: preparazione.link });
    }

    case 'due-fattori-attiva': {
      if (!cliente.dueFattori || cliente.dueFattori.attivo) return errore('Prima genera il codice QR.');
      if (await bloccato(`codice:${cliente.id}`, 5)) return troppiTentativi(15);
      if (!verifica(cliente.dueFattori, corpo.codice)) {
        await conta(`codice:${cliente.id}`, 15 * MINUTI);
        return errore('Il codice non corrisponde: controlla che l’ora del telefono sia giusta e riprova.');
      }
      const { codici, impronte } = nuoviCodiciRecupero();
      cliente.dueFattori.attivo = true;
      cliente.dueFattori.recupero = impronte;
      cliente.versione += 1; // le altre sessioni aperte devono rientrare con il codice
      await salvaCliente(cliente);
      return conCookie(json({ account: vistaAccount(cliente), codici }), cookieSessione(creaSessione(cliente)));
    }

    case 'due-fattori-disattiva':
    case 'due-fattori-nuovi-codici': {
      if (!cliente.dueFattori?.attivo) return errore('La verifica in due passaggi non è attiva.');
      if (await bloccato(`codice:${cliente.id}`, 5)) return troppiTentativi(15);
      if (!verifica(cliente.dueFattori, corpo.codice)) {
        await conta(`codice:${cliente.id}`, 15 * MINUTI);
        await pausa(800);
        return errore('Codice non valido.', 403);
      }
      if (corpo.azione === 'due-fattori-disattiva') {
        delete cliente.dueFattori;
        await salvaCliente(cliente);
        return json({ account: vistaAccount(cliente) });
      }
      const { codici, impronte } = nuoviCodiciRecupero();
      cliente.dueFattori.recupero = impronte;
      await salvaCliente(cliente);
      return json({ account: vistaAccount(cliente), codici });
    }

    case 'dispositivo': {
      const d = (corpo.dispositivo ?? {}) as Record<string, unknown>;
      const esistente = typeof d.id === 'string' ? cliente.dispositivi.find((x) => x.id === d.id) : undefined;
      const mesi = Math.round(Number(d.intervalloMesi));
      if (!Number.isFinite(mesi) || mesi < 1 || mesi > 120) return errore('Indica ogni quanti mesi va fatta la manutenzione (da 1 a 120).');
      if (d.ultimaManutenzione && !dataValida(d.ultimaManutenzione)) return errore('Data dell’ultima manutenzione non valida.');
      if (d.ultimaManutenzione && (d.ultimaManutenzione as string) > oggiIso()) return errore('L’ultima manutenzione non può essere nel futuro.');

      if (esistente) {
        esistente.matricola = testo(d.matricola, 60);
        esistente.ultimaManutenzione = testo(d.ultimaManutenzione, 10);
        esistente.intervalloMesi = mesi;
      } else {
        // apparecchiatura acquistata prima del sito o altrove
        const titolo = testo(d.titolo, 120);
        if (!titolo) return errore('Scrivi il nome del dispositivo.');
        if (!dataValida(d.acquistato)) return errore('Indica la data di acquisto.');
        if (cliente.dispositivi.length >= 100) return errore('Hai raggiunto il numero massimo di dispositivi.');
        cliente.dispositivi.push({
          id: nuovoNumero('manuale').toLowerCase(),
          prodottoId: testo(d.prodottoId, 120),
          titolo,
          acquistato: d.acquistato,
          matricola: testo(d.matricola, 60),
          ultimaManutenzione: testo(d.ultimaManutenzione, 10),
          intervalloMesi: mesi,
        });
      }
      await salvaCliente(cliente);
      return json({ account: vistaAccount(cliente) });
    }

    case 'rimuovi-dispositivo': {
      const prima = cliente.dispositivi.length;
      cliente.dispositivi = cliente.dispositivi.filter((d) => !(d.id === corpo.id && d.id.startsWith('manuale-')));
      if (cliente.dispositivi.length === prima) return errore('Si possono togliere solo i dispositivi aggiunti a mano.');
      await salvaCliente(cliente);
      return json({ account: vistaAccount(cliente) });
    }

    case 'assistenza': {
      const tipo = corpo.tipo as TipoAssistenza;
      if (!(tipo in TIPI_ASSISTENZA)) return errore('Scegli il tipo di richiesta.');
      const descrizione = testo(corpo.descrizione, 3000);
      if (!descrizione || descrizione.length < 10) return errore('Descrivi il problema in qualche parola.');
      const aperte = (await Promise.all(cliente.assistenza.slice(-20).map(leggiRichiesta))).filter((r) => r && r.stato !== 'chiusa');
      if (aperte.length >= 10) return errore('Hai già molte richieste aperte: ti contatteremo a breve.', 429);

      const dispositivo = typeof corpo.dispositivo === 'string' ? cliente.dispositivi.find((d) => d.id === corpo.dispositivo) : undefined;
      const adesso = new Date().toISOString();
      const richiesta: RichiestaAssistenza = {
        numero: nuovoNumero('AS'),
        creato: adesso,
        aggiornato: adesso,
        cliente: { id: cliente.id, nome: cliente.nome, email: cliente.email, telefono: cliente.telefono, professione: cliente.professione },
        ...(dispositivo && {
          dispositivo: { titolo: dispositivo.titolo, matricola: dispositivo.matricola, ordine: dispositivo.ordine, acquistato: dispositivo.acquistato },
        }),
        tipo,
        fermo: corpo.fermo === true,
        descrizione,
        stato: 'aperta',
        storico: [{ stato: 'aperta', data: adesso, autore: 'cliente' }],
      };
      await salvaRichiesta(richiesta);
      cliente.assistenza.push(richiesta.numero);
      await salvaCliente(cliente);
      await notifica(() =>
        inviaEmail({ email: emailNegozio() }, emailNuovaRichiestaNegozio(richiesta), [], { email: cliente.email, nome: cliente.nome }),
      );
      const emailInviata = await notifica(() => inviaEmail({ email: cliente.email, nome: cliente.nome }, emailConfermaRichiesta(richiesta)));
      return json({ richiesta, emailInviata });
    }

    case 'rispondi-assistenza': {
      const richiesta = typeof corpo.numero === 'string' && cliente.assistenza.includes(corpo.numero) ? await leggiRichiesta(corpo.numero) : null;
      if (!richiesta) return errore('Richiesta non trovata', 404);
      const nota = testo(corpo.nota, 3000);
      if (!nota) return errore('Scrivi un messaggio.');
      const adesso = new Date().toISOString();
      richiesta.stato = richiesta.stato === 'chiusa' || richiesta.stato === 'in_attesa_cliente' ? 'aperta' : richiesta.stato;
      richiesta.aggiornato = adesso;
      richiesta.storico.push({ stato: richiesta.stato, data: adesso, nota, autore: 'cliente' });
      await salvaRichiesta(richiesta);
      await notifica(() =>
        inviaEmail(
          { email: emailNegozio() },
          { oggetto: `Assistenza ${richiesta.numero}: nuovo messaggio da ${cliente.nome}`, html: emailNuovaRichiestaNegozio({ ...richiesta, descrizione: nota }).html },
          [],
          { email: cliente.email, nome: cliente.nome },
        ),
      );
      return json({ richiesta });
    }

    case 'preventivo': {
      if (cliente.preventivi.length >= 200) cliente.preventivi = cliente.preventivi.slice(-150);
      const [catalogo, schede] = await Promise.all([leggiCatalogo(req), leggiSchede(req)]);
      const codici = Object.fromEntries(Object.entries(schede).map(([id, s]) => [id, s.codice]));
      const preventivo = creaPreventivo(
        nuovoNumero('PV'),
        Array.isArray(corpo.carrello) ? corpo.carrello : [],
        catalogo,
        cliente,
        codici,
        testo(corpo.note, 500),
      );
      if (!preventivo) return errore('Il carrello è vuoto o i prodotti non hanno un prezzo pubblicato.');
      await archivioPreventivi().setJSON(preventivo.numero, preventivo);
      cliente.preventivi.push(preventivo.numero);
      await salvaCliente(cliente);
      await notifica(() =>
        inviaEmail({ email: emailNegozio() }, emailNuovoPreventivoNegozio(preventivo), [], { email: cliente.email, nome: cliente.nome }),
      );
      return json({ numero: preventivo.numero });
    }

    default:
      return errore('Azione sconosciuta');
  }
}

export const config: Config = { path: '/api/account' };
