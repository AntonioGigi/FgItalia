import { beforeEach, describe, expect, it, vi } from 'vitest';

// ——— finti servizi esterni: archivio dati, Brevo e catalogo del sito ———
const archivi = new Map<string, Map<string, unknown>>();
vi.mock('../server/lib/archivio', () => ({
  getStore: ({ name }: { name: string }) => {
    if (!archivi.has(name)) archivi.set(name, new Map());
    const a = archivi.get(name)!;
    return {
      get: async (k: string) => (a.has(k) ? structuredClone(a.get(k)) : null),
      set: async (k: string, v: unknown) => void a.set(k, v),
      setJSON: async (k: string, v: unknown) => void a.set(k, structuredClone(v)),
      delete: async (k: string) => void a.delete(k),
      list: async () => ({ blobs: [...a.keys()].map((key) => ({ key })) }),
    };
  },
}));
const email: { a: string; oggetto: string; html: string }[] = [];
vi.stubGlobal('fetch', async (url: string, opzioni?: RequestInit) => {
  if (url.endsWith('/smtp/email')) {
    const b = JSON.parse(String(opzioni?.body));
    email.push({ a: b.to[0].email, oggetto: b.subject, html: b.htmlContent });
  }
  if (url.endsWith('/api/catalogo.json'))
    return new Response(JSON.stringify({ prodotti: { tecar: { titolo: 'Tecar', prezzo: 1000 } } }), { status: 200 });
  return new Response(JSON.stringify({ id: 1 }), { status: 201 });
});
vi.spyOn(globalThis, 'setTimeout').mockImplementation(((fn: () => void) => (fn(), 0)) as unknown as typeof setTimeout);

Object.assign(process.env, {
  URL: 'https://www.fgitalia.it',
  BREVO_API_KEY: 'brevo',
  EMAIL_MITTENTE: 'ordini@fgitalia.it',
  ADMIN_PASSWORD: 'una-password-lunga',
  SESSION_SECRET: 'segreto-di-prova',
});

const { default: gestione } = await import('../server/funzioni/gestione-ordini.mts');
const { default: cmsToken } = await import('../server/funzioni/cms-token.mts');
const { creaGettone } = await import('../server/lib/accesso');
const { codice, daBase32, passoAttuale } = await import('../server/lib/dueFattori');

let ipN = 0;
const chiama = async (corpo: Record<string, unknown>, gettone?: string) => {
  const r = await gestione(
    new Request('https://www.fgitalia.it/api/gestione-ordini', {
      method: 'POST',
      body: JSON.stringify(corpo),
      headers: { 'content-type': 'application/json', 'cf-connecting-ip': `20.0.0.${++ipN % 250}`, ...(gettone && { authorization: `Bearer ${gettone}` }) },
    }),
  );
  const tipo = r.headers.get('content-type') ?? '';
  return { status: r.status, dati: tipo.includes('json') ? await r.json() : null };
};
const admin = () => creaGettone('una-password-lunga');

/** Invito, password e verifica in due passaggi: restituisce gettone e codici di recupero */
async function nuovoCollaboratore(nome = 'Marco', indirizzo = 'marco@example.com') {
  const inv = await chiama({ azione: 'collaboratore-invita', nome, email: indirizzo }, admin());
  expect(inv.status).toBe(200);
  const link = new URL(inv.dati.link).searchParams.get('invito')!;
  const pw = await chiama({ azione: 'invito-password', invito: link, password: 'Fisio-Catania-2026' });
  expect(pw.status).toBe(200);
  const att = await chiama({ azione: 'invito-attiva', invito: link, codice: codice(daBase32(pw.dati.chiave.replace(/\s/g, '')), passoAttuale()) });
  expect(att.status).toBe(200);
  return { gettone: att.dati.gettone as string, codici: att.dati.codici as string[], link, id: inv.dati.collaboratore.id as string };
}

const preventivo = (sconto: number, extra: Record<string, unknown> = {}) => ({
  azione: 'preventivo-salva',
  cliente: { nome: 'Studio Rossi', email: 'studio@example.com' },
  righe: [{ id: 'tecar', titolo: 'Tecar', quantita: 1, prezzo: 1000, sconto }],
  ...extra,
});

beforeEach(() => {
  archivi.clear();
  email.length = 0;
});

describe('invito e accesso dei collaboratori', () => {
  it('invito via email, password, 2FA obbligatoria; il link vale una volta sola', async () => {
    const { gettone, codici, link } = await nuovoCollaboratore();
    expect(email.some((e) => e.a === 'marco@example.com' && e.html.includes('invito='))).toBe(true);
    expect(codici).toHaveLength(8);
    expect((await chiama({ azione: 'chi-sono' }, gettone)).dati).toMatchObject({ ruolo: 'collaboratore', nome: 'Marco', scontoMassimo: 10 });
    expect((await chiama({ azione: 'invito-leggi', invito: link })).status).toBe(400);
  });

  it('accesso con email, password e codice; senza codice lo chiede', async () => {
    const { codici } = await nuovoCollaboratore();
    const base = { azione: 'accedi', email: 'Marco@Example.com', password: 'Fisio-Catania-2026' };
    expect((await chiama(base)).dati).toEqual({ serveCodice: true });
    expect((await chiama({ ...base, password: 'sbagliata-123' })).status).toBe(401);
    expect((await chiama({ ...base, codice: '000000' })).status).toBe(401);
    const ok = await chiama({ ...base, codice: codici[0] });
    expect(ok.dati.ruolo).toBe('collaboratore');
    expect((await chiama({ azione: 'chi-sono' }, ok.dati.gettone)).status).toBe(200);
  });

  it('un collaboratore non entra con la password del titolare né apre il CMS', async () => {
    const { gettone } = await nuovoCollaboratore();
    const r = await cmsToken(new Request('https://x/api/cms-token', { method: 'POST', headers: { authorization: `Bearer ${gettone}` } }));
    expect(r.status).toBe(401);
  });

  it('disattivato o reinvitato: la sessione aperta si chiude subito', async () => {
    const { gettone, id } = await nuovoCollaboratore();
    await chiama({ azione: 'collaboratore-stato', id, attivo: false }, admin());
    expect((await chiama({ azione: 'chi-sono' }, gettone)).status).toBe(401);
    await chiama({ azione: 'collaboratore-stato', id, attivo: true }, admin());
    expect((await chiama({ azione: 'chi-sono' }, gettone)).status).toBe(401);
  });

  it('la sessione di un collaboratore dura 8 ore', async () => {
    const { gettone } = await nuovoCollaboratore();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 8 * 3600_000 + 60_000);
    try {
      expect((await chiama({ azione: 'chi-sono' }, gettone)).status).toBe(401);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('permessi dei collaboratori', () => {
  it('le funzioni del titolare rispondono 403', async () => {
    const { gettone } = await nuovoCollaboratore();
    for (const azione of ['aggiorna', 'carica-fattura', 'copia-sicurezza', 'sicurezza-stato', 'preventivo-elimina', 'collaboratori-elenco', 'registro-elenco', 'preventivo-approva', 'prova-email'])
      expect((await chiama({ azione }, gettone)).status, azione).toBe(403);
    expect((await chiama({ azione: 'elenco' }, gettone)).status).toBe(200);
    expect((await chiama({ azione: 'messaggi-elenco' }, gettone)).status).toBe(200);
    expect((await chiama({ azione: 'assistenza-elenco' }, gettone)).status).toBe(200);
  });

  it('ogni collaboratore vede solo i suoi preventivi, il titolare li vede tutti', async () => {
    const marco = await nuovoCollaboratore();
    const lucia = await nuovoCollaboratore('Lucia', 'lucia@example.com');
    const p = (await chiama(preventivo(5), marco.gettone)).dati.preventivo;
    await chiama(preventivo(0), lucia.gettone);
    await chiama(preventivo(0), admin());
    expect((await chiama({ azione: 'preventivi-elenco' }, marco.gettone)).dati).toHaveLength(1);
    expect((await chiama({ azione: 'preventivi-elenco' }, admin())).dati).toHaveLength(3);
    expect((await chiama({ azione: 'preventivo-leggi', numero: p.numero }, lucia.gettone)).status).toBe(404);
    expect((await chiama({ ...preventivo(0), numero: p.numero }, lucia.gettone)).status).toBe(404);
    expect(p.creatoDa).toEqual({ id: marco.id, nome: 'Marco' });
  });
});

describe('sconto massimo e approvazione', () => {
  it('entro il 10% si scarica subito; oltre serve l’approvazione del titolare', async () => {
    const { gettone } = await nuovoCollaboratore();
    const ok = (await chiama(preventivo(10), gettone)).dati;
    expect(ok.preventivo.stato).toBeUndefined();
    expect((await chiama({ azione: 'preventivo-pdf', numero: ok.preventivo.numero }, gettone)).status).toBe(200);

    email.length = 0;
    const alto = (await chiama(preventivo(15, { inviaEmail: true }), gettone)).dati;
    expect(alto.preventivo.stato).toBe('da_approvare');
    expect(alto.emailInviata).toBe(false);
    expect(email).toHaveLength(1);
    expect(email[0].oggetto).toMatch(/approva/i);
    const numero = alto.preventivo.numero;
    expect((await chiama({ azione: 'preventivo-pdf', numero }, gettone)).status).toBe(403);

    expect((await chiama({ azione: 'preventivo-approva', numero }, admin())).dati.stato).toBe('approvato');
    expect(email.some((e) => e.a === 'marco@example.com')).toBe(true);
    expect((await chiama({ azione: 'preventivo-pdf', numero }, gettone)).status).toBe(200);
    // risalvato uguale resta approvato; cambiato serve una nuova approvazione
    expect((await chiama({ ...preventivo(15), numero }, gettone)).dati.preventivo.stato).toBe('approvato');
    expect((await chiama({ ...preventivo(20), numero }, gettone)).dati.preventivo.stato).toBe('da_approvare');
  });

  it('conta anche il prezzo abbassato rispetto al listino del sito', async () => {
    const { gettone } = await nuovoCollaboratore();
    const r = (await chiama({ ...preventivo(0), righe: [{ id: 'tecar', titolo: 'Tecar', quantita: 1, prezzo: 800 }] }, gettone)).dati;
    expect(r.preventivo.stato).toBe('da_approvare');
    expect(r.preventivo.approvazione.scontoRichiesto).toBe(20);
  });

  it('il titolare può cambiare lo sconto massimo', async () => {
    const { gettone } = await nuovoCollaboratore();
    await chiama({ azione: 'collaboratori-impostazioni', scontoMassimo: 20 }, admin());
    expect((await chiama(preventivo(15), gettone)).dati.preventivo.stato).toBeUndefined();
  });

  it('il collaboratore annulla ma non elimina; tutto finisce nel registro', async () => {
    const { gettone } = await nuovoCollaboratore();
    const numero = (await chiama(preventivo(0), gettone)).dati.preventivo.numero;
    expect((await chiama({ azione: 'preventivo-elimina', numero }, gettone)).status).toBe(403);
    expect((await chiama({ azione: 'preventivo-annulla', numero }, gettone)).dati.stato).toBe('annullato');
    expect((await chiama({ azione: 'preventivo-pdf', numero }, gettone)).status).toBe(403);
    expect((await chiama({ ...preventivo(0), numero }, gettone)).status).toBe(400);
    const registro = (await chiama({ azione: 'registro-elenco' }, admin())).dati as { chi: { nome: string }; azione: string }[];
    const azioni = registro.filter((v) => v.chi.nome === 'Marco').map((v) => v.azione);
    expect(azioni).toEqual(expect.arrayContaining([`Preventivo ${numero} creato`, `Preventivo ${numero} annullato`, expect.stringContaining('Accesso attivato')]));
  });
});

describe('regole aggiuntive dei preventivi', () => {
  it('soglia di importo e voci libere troppo care chiedono l’approvazione', async () => {
    const { gettone } = await nuovoCollaboratore();
    await chiama({ azione: 'collaboratori-impostazioni', sogliaImporto: 900, vociLibereMassimo: 200 }, admin());
    const caro = (await chiama(preventivo(0), gettone)).dati.preventivo;
    expect(caro.stato).toBe('da_approvare');
    expect(caro.approvazione.motivi.join()).toContain('importo');
    const libera = (await chiama({ ...preventivo(0), righe: [{ titolo: 'Lettino su misura', quantita: 1, prezzo: 500 }] }, gettone)).dati.preventivo;
    expect(libera.stato).toBe('da_approvare');
    expect(libera.approvazione.motivi.join()).toContain('voce libera');
    const piccola = (await chiama({ ...preventivo(0), righe: [{ titolo: 'Elettrodi', quantita: 2, prezzo: 50 }] }, gettone)).dati.preventivo;
    expect(piccola.stato).toBeUndefined();
  });

  it('sconto massimo personale e referente nel preventivo', async () => {
    const { gettone, id } = await nuovoCollaboratore();
    await chiama({ azione: 'collaboratore-modifica', id, scontoMassimo: 20, telefono: '333 1234567' }, admin());
    const p = (await chiama(preventivo(15), gettone)).dati.preventivo;
    expect(p.stato).toBeUndefined();
    expect(p.referente).toEqual({ nome: 'Marco', email: 'marco@example.com', telefono: '333 1234567' });
    expect((await chiama({ azione: 'chi-sono' }, gettone)).dati.scontoMassimo).toBe(20);
  });

  it('i preventivi di chi va via passano a un altro collaboratore', async () => {
    const marco = await nuovoCollaboratore();
    const lucia = await nuovoCollaboratore('Lucia', 'lucia@example.com');
    await chiama(preventivo(0), marco.gettone);
    await chiama(preventivo(0), marco.gettone);
    expect((await chiama({ azione: 'collaboratore-trasferisci', id: marco.id, a: lucia.id }, admin())).dati.spostati).toBe(2);
    expect((await chiama({ azione: 'preventivi-elenco' }, lucia.gettone)).dati).toHaveLength(2);
    expect((await chiama({ azione: 'preventivi-elenco' }, marco.gettone)).dati).toHaveLength(0);
  });
});

describe('squadra e account', () => {
  it('presa in carico di un messaggio', async () => {
    const { gettone } = await nuovoCollaboratore();
    const { archivioMessaggi } = await import('../server/lib/messaggi');
    await archivioMessaggi().setJSON('20261201100000-aaaaaaaa', { id: '20261201100000-aaaaaaaa', tipo: 'preventivo', ricevuto: '2026-12-01T10:00:00Z', nome: 'Anna', email: 'a@example.com', dettagli: [], letto: false, archiviato: false });
    const m = (await chiama({ azione: 'prendi-in-carico', tipo: 'messaggio', id: '20261201100000-aaaaaaaa' }, gettone)).dati;
    expect(m.incaricato.nome).toBe('Marco');
    const lasciato = (await chiama({ azione: 'prendi-in-carico', tipo: 'messaggio', id: m.id, prendi: false }, gettone)).dati;
    expect(lasciato.incaricato).toBeUndefined();
  });

  it('cambio password: serve quella attuale e il codice; le altre sessioni si chiudono', async () => {
    const { gettone, codici } = await nuovoCollaboratore();
    const sbagliata = await chiama({ azione: 'cambia-password', attuale: 'no-no-no-no', nuova: 'Nuova-Password-2027', codice: codici[0] }, gettone);
    expect(sbagliata.status).toBe(400);
    const ok = await chiama({ azione: 'cambia-password', attuale: 'Fisio-Catania-2026', nuova: 'Nuova-Password-2027', codice: codici[1] }, gettone);
    expect(ok.status).toBe(200);
    expect((await chiama({ azione: 'chi-sono' }, gettone)).status).toBe(401);
    expect((await chiama({ azione: 'chi-sono' }, ok.dati.gettone)).status).toBe(200);
    const accesso = await chiama({ azione: 'accedi', email: 'marco@example.com', password: 'Nuova-Password-2027', codice: codici[2] });
    expect(accesso.dati.gettone).toBeTruthy();
  });

  it('accesso da un dispositivo nuovo: il titolare riceve un avviso', async () => {
    const { codici } = await nuovoCollaboratore();
    const base = { azione: 'accedi', email: 'marco@example.com', password: 'Fisio-Catania-2026' };
    await chiama({ ...base, codice: codici[0], dispositivo: 'telefono-di-marco-1' });
    email.length = 0;
    await chiama({ ...base, codice: codici[1], dispositivo: 'telefono-di-marco-1' });
    expect(email).toHaveLength(0);
    await chiama({ ...base, codice: codici[2], dispositivo: 'computer-sconosciuto-9' });
    expect(email.map((e) => e.oggetto).join()).toMatch(/dispositivo nuovo/);
  });

  it('dopo 60 giorni senza accessi l’account viene sospeso', async () => {
    const { codici, id } = await nuovoCollaboratore();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 61 * 86_400_000);
    try {
      const r = await chiama({ azione: 'accedi', email: 'marco@example.com', password: 'Fisio-Catania-2026', codice: codici[0] });
      expect(r.status).toBe(403);
      expect(r.dati.errore).toMatch(/60 giorni/);
      await chiama({ azione: 'collaboratore-stato', id, attivo: true }, admin());
      const dopo = await chiama({ azione: 'accedi', email: 'marco@example.com', password: 'Fisio-Catania-2026', codice: codici[1] });
      expect(dopo.dati.gettone).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('lettera privacy in PDF', async () => {
    const { id } = await nuovoCollaboratore();
    const r = await gestione(
      new Request('https://www.fgitalia.it/api/gestione-ordini', {
        method: 'POST',
        body: JSON.stringify({ azione: 'collaboratore-lettera', id }),
        headers: { authorization: `Bearer ${admin()}` },
      }),
    );
    expect(r.headers.get('content-type')).toBe('application/pdf');
    expect(new TextDecoder().decode((await r.arrayBuffer()).slice(0, 5))).toBe('%PDF-');
  });
});

describe('registro e riepilogo', () => {
  it('il registro tiene solo gli ultimi 12 mesi', async () => {
    const { archivioRegistro, leggiRegistro } = await import('../server/lib/collaboratori');
    await archivioRegistro().setJSON('2024-01-01T10:00:00.000Z-aaaaaa', { data: '2024-01-01T10:00:00.000Z', chi: { id: 'admin', nome: 'Titolare', ruolo: 'admin' }, azione: 'vecchia' });
    await chiama({ azione: 'chi-sono' }, admin());
    await leggiRegistro();
    expect([...archivi.get('registro-attivita')!.keys()].some((k) => k.startsWith('2024'))).toBe(false);
  });

  it('riepilogo del mattino solo se scelto e solo con attività dei collaboratori', async () => {
    const { default: riepilogo } = await import('../server/funzioni/riepilogo-collaboratori.mts');
    const { gettone } = await nuovoCollaboratore();
    await chiama(preventivo(0), gettone);
    email.length = 0;
    expect(await (await riepilogo()).json()).toMatchObject({ inviato: false });
    await chiama({ azione: 'collaboratori-impostazioni', avvisi: 'riepilogo' }, admin());
    expect(await (await riepilogo()).json()).toMatchObject({ inviato: true });
    expect(email[0].oggetto).toMatch(/riepilogo/);
    expect(email[0].html).toContain('Marco');
  });
});

describe('finanziamenti nei preventivi', () => {
  const leasing = { tipo: 'leasing', tabella: 'leasing', mesi: 36, coefficiente: 3.1, importo: null, descrizione: '', anticipo: 10, riscatto: 1, speseIniziali: 0, speseRata: 0, pianoInPdf: true };

  it('il titolare salva i coefficienti, il collaboratore li usa ma non li cambia', async () => {
    const vuote = (await chiama({ azione: 'coefficienti-leggi' }, admin())).dati;
    expect(vuote.map((t: { tipo: string }) => t.tipo)).toEqual(['leasing', 'noleggio', 'prestito']);
    vuote[0].righe[0].coefficiente = 4.5;
    expect((await chiama({ azione: 'coefficienti-salva', tabelle: vuote }, admin())).status).toBe(200);
    const { gettone } = await nuovoCollaboratore();
    const { dati } = await chiama({ azione: 'preventivo-strumenti' }, gettone);
    expect(dati.tabelle[0].righe[0]).toEqual({ mesi: 24, finoA: null, coefficiente: 4.5 });
    expect((await chiama({ azione: 'coefficienti-salva', tabelle: [] }, gettone)).status).toBe(403);
    expect((await chiama({ azione: 'coefficienti-salva', tabelle: [{ nome: '' }] }, admin())).status).toBe(400);
  });

  it('restano nel preventivo, finiscono nell’email e nel PDF; quelli sbagliati si fermano', async () => {
    const libero = { ...leasing, tipo: 'noleggio', tabella: '', importo: 2500, descrizione: 'Lettino fuori catalogo' };
    const r = await chiama(preventivo(0, { finanziamenti: [leasing, libero], inviaEmail: true }), admin());
    expect(r.status).toBe(200);
    expect(r.dati.preventivo.finanziamenti).toHaveLength(2);
    // 1.000 € - 10% di anticipo = 900 € × 3,1%
    const posta = email.find((e) => e.a === 'studio@example.com')!.html.replace(/\u00a0/g, ' ');
    expect(posta).toContain('27,90 € + IVA al mese');
    expect(posta).toContain('69,75 €');
    expect((await chiama({ azione: 'preventivo-pdf', numero: r.dati.preventivo.numero }, admin())).status).toBe(200);
    const no = await chiama(preventivo(0, { finanziamenti: [{ ...leasing, coefficiente: 0.031 }] }), admin());
    expect(no.status).toBe(400);
    expect(no.dati.errore).toContain('Finanziamento 1 (Leasing)');
  });
});
