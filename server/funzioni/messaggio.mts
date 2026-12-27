import type { Config, Context } from '../lib/tipi';
import { errore, json, urlSito } from '../lib/ambiente';
import { emailNegozio, escape, inviaEmail, pagina } from '../lib/email';
import { ipRichiesta, ORE, superaLimite } from '../lib/limiti';
import { archivioMessaggi, nuovoIdMessaggio, type Messaggio } from '../lib/messaggi';

const MODULI = {
  preventivo: {
    titolo: 'Richiesta di preventivo',
    campi: { struttura: 'Studio / struttura', categoria: 'Categoria', prodotto: 'Prodotto' },
    testo: 'messaggio',
  },
  corsi: {
    titolo: 'Iscrizione a un corso',
    campi: { corso: 'Corso', professione: 'Professione' },
    testo: undefined,
  },
  dimostrazione: {
    titolo: 'Richiesta di dimostrazione',
    campi: { prodotto: 'Apparecchiatura', struttura: 'Studio / struttura', dove: 'Dove', giorno: 'Giorno preferito', fascia: 'Orario' },
    testo: 'messaggio',
  },
  // chi risponde "No" alla finestra iniziale (src/components/AvvisoProfessionisti.astro)
  privato: {
    titolo: 'Richiesta di un privato',
    campi: {},
    testo: 'messaggio',
  },
} as const;

/** Indirizzo dello studio e posizione (lat,lng dal telefono) per la dimostrazione */
function luogo(campo: (nome: string, massimo?: number) => string) {
  const via = campo('indirizzo', 160);
  const citta = campo('citta', 80);
  const cap = campo('cap', 5).replace(/\D/g, '');
  const provincia = campo('provincia', 2).toUpperCase().replace(/[^A-Z]/g, '');
  const indirizzo = [via, [cap, citta, provincia && `(${provincia})`].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  const posizione = campo('posizione', 40);
  const coordinate = /^-?\d{1,2}\.\d+,-?\d{1,3}\.\d+$/.test(posizione) ? posizione : '';
  return [
    { etichetta: 'Indirizzo', valore: indirizzo },
    { etichetta: 'Posizione', valore: coordinate },
  ];
}

/** Link a Google Maps per indirizzo o posizione */
export function linkMappa(d: { etichetta: string; valore: string }): string | undefined {
  if (d.etichetta !== 'Indirizzo' && d.etichetta !== 'Posizione') return undefined;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(d.valore)}`;
}

const vai = (percorso: string) => new Response(null, { status: 303, headers: { Location: `${urlSito()}${percorso}` } });

/**
 * Riceve i moduli "Richiedi un preventivo" e "Iscriviti a un corso": salva il messaggio
 * nel pannello (scheda Messaggi), avvisa FGItalia per email (rispondendo si scrive
 * direttamente al cliente) e porta il visitatore alla pagina di ringraziamento.
 * Il modulo dei privati resta nella finestra iniziale: riceve la risposta in JSON.
 */
export default async (req: Request, context?: Context) => {
  if (req.method !== 'POST') return new Response('Metodo non consentito', { status: 405 });
  const dati = await req.formData().catch(() => null);
  if (!dati) return vai('/contatti/');

  const tipo = String(dati.get('form-name') ?? '') as keyof typeof MODULI;
  const modulo = MODULI[tipo];
  if (!modulo) return vai('/contatti/');
  const ritorno = tipo === 'corsi' ? '/corsi/#iscrizione' : tipo === 'dimostrazione' ? '/prodotti/' : '/contatti/#preventivo';

  // campo nascosto anti-spam: le persone non lo vedono, i robot sì
  const privato = tipo === 'privato';
  if (dati.get('sito-web')) return privato ? json({ ok: true }) : vai('/grazie/');
  if (await superaLimite(`messaggio-ip:${ipRichiesta(req, context)}`, 10, ORE)) {
    const troppi = 'Troppi messaggi da questa connessione: riprova fra un’ora oppure chiamaci o scrivici su WhatsApp.';
    if (privato) return errore(troppi, 429);
    return new Response(troppi, { status: 429, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  }

  const campo = (nome: string, massimo = 300) => String(dati.get(nome) ?? '').trim().slice(0, massimo);
  // i privati hanno un campo solo: "Telefono o email"
  const contatto = campo('contatto', 200);
  const email = (privato ? (contatto.includes('@') ? contatto : '') : campo('email', 200)).toLowerCase();
  const telefono = privato ? (contatto.includes('@') ? '' : contatto.slice(0, 40)) : campo('telefono', 40);
  const nome = campo('nome', 120);
  const testo = modulo.testo ? campo(modulo.testo, 5000) : '';
  // nella richiesta di dimostrazione il messaggio è facoltativo
  const testoObbligatorio = modulo.testo && tipo !== 'dimostrazione';
  const emailValida = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  if (privato) {
    if (!nome || !testo) return errore('Scrivi il tuo nome e di cosa hai bisogno.');
    if (!emailValida && !/^\+?\d{6,15}$/.test(telefono.replace(/[\s./()-]/g, ''))) return errore('Controlla il telefono o l’email: ci servono per risponderti.');
    if (dati.get('privacy') !== 'on') return errore('Per inviare la richiesta serve la spunta sulla privacy.');
  } else if (!nome || !emailValida || (testoObbligatorio && !testo) || dati.get('privacy') !== 'on') return vai(ritorno);

  const messaggio: Messaggio = {
    id: nuovoIdMessaggio(),
    tipo,
    ricevuto: new Date().toISOString(),
    nome,
    email,
    telefono: telefono || undefined,
    dettagli: [
      ...Object.entries(modulo.campi).map(([chiave, etichetta]) => ({ etichetta, valore: campo(chiave) })),
      ...(tipo === 'dimostrazione' ? luogo(campo) : []),
    ].filter((d) => d.valore),
    testo: testo || undefined,
    letto: false,
    archiviato: false,
  };
  await archivioMessaggi().setJSON(messaggio.id, messaggio);

  try {
    const righe = [
      `<strong>Nome:</strong> ${escape(nome)}`,
      email && `<strong>Email:</strong> <a href="mailto:${escape(email)}">${escape(email)}</a>`,
      messaggio.telefono && `<strong>Telefono:</strong> <a href="tel:${escape(messaggio.telefono.replace(/[^\d+]/g, ''))}">${escape(messaggio.telefono)}</a>`,
      ...messaggio.dettagli.map((d) => {
        const maps = linkMappa(d);
        return `<strong>${escape(d.etichetta)}:</strong> ${escape(d.valore)}${maps ? ` · <a href="${escape(maps)}">Apri in Google Maps</a>` : ''}`;
      }),
    ].filter(Boolean);
    await inviaEmail(
      { email: emailNegozio() },
      {
        oggetto: `${modulo.titolo} da ${nome}`,
        html: pagina(
          modulo.titolo,
          `<p>${righe.join('<br>')}</p>${testo ? `<p style="padding:14px 16px;background:#f4f7fa;border-radius:10px">${escape(testo).replace(/\n/g, '<br>')}</p>` : ''}
${privato ? '<p>Non è un professionista: ha scritto dalla finestra iniziale del sito, senza vedere il catalogo.</p>' : ''}
<p>${email ? `Rispondi a questa email per scrivere direttamente a ${escape(nome)}.` : 'Ha lasciato solo il telefono: va richiamato.'} Trovi il messaggio anche nel <a href="${urlSito()}/gestione-ordini/#messaggi">pannello, scheda Messaggi</a>.</p>`,
        ),
      },
      [],
      email ? { email, nome } : undefined,
    );
  } catch (e) {
    // il messaggio è comunque salvato nel pannello
    console.error('Email di avviso del messaggio non inviata', e);
  }
  if (privato) return json({ ok: true });
  return vai(tipo === 'dimostrazione' ? '/grazie/?dimostrazione=1' : '/grazie/');
};

export const config: Config = { path: '/api/messaggio' };
