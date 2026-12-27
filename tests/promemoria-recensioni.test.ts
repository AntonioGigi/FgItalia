import { beforeEach, describe, expect, it, vi } from 'vitest';

const archivi = new Map<string, Map<string, any>>();
const archivio = (name: string) => archivi.get(name) ?? archivi.set(name, new Map()).get(name)!;
vi.mock('../server/lib/archivio', () => ({
  getStore: ({ name }: { name: string }) => ({
    get: async (k: string) => structuredClone(archivio(name).get(k)) ?? null,
    set: async (k: string, v: unknown) => void archivio(name).set(k, v),
    setJSON: async (k: string, v: unknown) => void archivio(name).set(k, structuredClone(v)),
    delete: async (k: string) => void archivio(name).delete(k),
    list: async () => ({ blobs: [...archivio(name).keys()].map((key) => ({ key })) }),
  }),
}));
const email: { a: string; oggetto: string; html: string; allegati: number }[] = [];
let brevoRotto = false;
vi.stubGlobal('fetch', async (url: string, o?: RequestInit) => {
  if (url.endsWith('/smtp/email')) {
    if (brevoRotto) return new Response('no', { status: 500 });
    const b = JSON.parse(String(o?.body));
    email.push({ a: b.to[0].email, oggetto: b.subject, html: b.htmlContent, allegati: b.attachment?.length ?? 0 });
  }
  return new Response('{}', { status: 200 });
});
Object.assign(process.env, { URL: 'https://www.fgitalia.it', BREVO_API_KEY: 'b', EMAIL_MITTENTE: 'ordini@fgitalia.it', EMAIL_NOTIFICHE: 'papa@example.com', ADMIN_PASSWORD: 'una-password-lunga' });

const { default: promemoria } = await import('../server/funzioni/promemoria-preventivi.mts');
const { default: recensioni } = await import('../server/funzioni/recensioni.mts');
const { default: ordine } = await import('../server/funzioni/ordine.mts');
const { default: gestione } = await import('../server/funzioni/gestione-ordini.mts');
const { creaGettone } = await import('../server/lib/accesso');
const { creaPreventivoManuale, daRicordare } = await import('../server/lib/pratiche');

const giorni = (n: number) => new Date(Date.now() + n * 86_400_000);
const pannello = async (corpo: Record<string, unknown>) => {
  const r = await gestione(new Request('https://x/api/gestione-ordini', { method: 'POST', body: JSON.stringify(corpo), headers: { authorization: `Bearer ${creaGettone('una-password-lunga')}` } }));
  return { status: r.status, dati: await r.json() };
};
beforeEach(() => {
  archivi.clear();
  email.length = 0;
  brevoRotto = false;
});

describe('promemoria dei preventivi', () => {
  let n = 0;
  /** preventivo di 30 giorni che scade fra `fra` giorni */
  const preventivo = (fra: number, extra: Record<string, unknown> = {}, inviato = true) => {
    const numero = `PV-261201-AAA${'ABCDEFGHJK'[n++ % 10]}`;
    const creato = giorni(fra - 30);
    const p = creaPreventivoManuale(numero, { cliente: { id: '', nome: 'Anna', email: 'anna@example.com', fatturazione: {} }, righe: [{ titolo: 'Tecar', quantita: 1, prezzo: 1000 }] }, creato)!;
    archivio('preventivi').set(numero, { ...p, storico: inviato ? [{ data: creato.toISOString(), chi: 'Titolare', azione: 'Inviato a anna@example.com' }] : [], ...extra });
    return numero;
  };
  const avvia = async () => (await promemoria()).json();
  const alCliente = () => email.filter((e) => e.a === 'anna@example.com');

  it('scrive al cliente una volta sola, con il PDF, e manda il riepilogo al negozio', async () => {
    const numero = preventivo(4);
    preventivo(12);
    expect(await avvia()).toEqual({ inviati: 1, inScadenza: 1 });
    expect(alCliente()).toHaveLength(1);
    expect(alCliente()[0]).toMatchObject({ allegati: 1 });
    expect(alCliente()[0].oggetto).toContain(numero);
    expect(email.find((e) => e.a === 'papa@example.com')!.html).toContain('Promemoria inviato al cliente');
    expect(await avvia()).toEqual({ inviati: 0, inScadenza: 0 });
    expect(email).toHaveLength(2);
  });

  it('non disturba chi ha accettato, ha annullato o è già scaduto', async () => {
    preventivo(3, { accettato: giorni(-1).toISOString() });
    preventivo(3, { stato: 'annullato' });
    preventivo(3, { stato: 'da_approvare' });
    preventivo(-1);
    expect(await avvia()).toEqual({ inviati: 0, inScadenza: 0 });
  });

  it('spento, mai inviato o già ordinato: avvisa solo il negozio', async () => {
    preventivo(3, { promemoria: false });
    preventivo(3, {}, false);
    expect(await avvia()).toEqual({ inviati: 0, inScadenza: 2 });
    archivio('ordini').set('FG-1', { creato: giorni(-1).toISOString(), pagato: true, stato: 'ricevuto', cliente: { email: 'Anna@example.com' } });
    preventivo(3);
    expect(await avvia()).toEqual({ inviati: 0, inScadenza: 1 });
    expect(alCliente()).toHaveLength(0);
  });

  it('se l’email non parte riprova il giorno dopo', async () => {
    preventivo(3);
    brevoRotto = true;
    expect(await avvia()).toEqual({ inviati: 0, inScadenza: 0 });
    brevoRotto = false;
    expect(await avvia()).toEqual({ inviati: 1, inScadenza: 1 });
  });

  it('preventivi brevi: solo nell’ultimo terzo, mai il giorno in cui sono stati fatti', () => {
    const p = creaPreventivoManuale('PV-261201-ZZZZ', { cliente: { id: '', nome: 'A', email: 'a@b.it', fatturazione: {} }, righe: [{ titolo: 'x', quantita: 1, prezzo: 1 }], validitaGiorni: 6 }, new Date('2026-12-01T09:00:00Z'))!;
    expect(daRicordare(p, '2026-12-01')).toBe(false);
    expect(daRicordare(p, '2026-12-04')).toBe(false);
    expect(daRicordare(p, '2026-12-05')).toBe(true);
    expect(daRicordare({ ...p, ricordato: p.validoFino }, '2026-12-05')).toBe(false);
  });

  it('dal pannello: accettato e promemoria restano dopo le modifiche', async () => {
    const corpo = { azione: 'preventivo-salva', cliente: { nome: 'Anna', email: 'anna@example.com' }, righe: [{ titolo: 'Tecar', quantita: 1, prezzo: 1000 }], promemoria: false };
    const { numero } = (await pannello(corpo)).dati.preventivo;
    expect(archivio('preventivi').get(numero).promemoria).toBe(false);
    expect((await pannello({ azione: 'preventivo-accettato', numero })).dati.accettato).toBeTruthy();
    const dopo = (await pannello({ ...corpo, numero, promemoria: true })).dati.preventivo;
    expect(dopo.accettato).toBeTruthy();
    expect(dopo.promemoria).toBeUndefined();
    expect((await pannello({ azione: 'preventivo-accettato', numero, accettato: false })).dati.accettato).toBeUndefined();
  });
});

describe('recensioni verificate', () => {
  const N = 'FG-261201-ABCD';
  const metti = (extra = {}) =>
    archivio('ordini').set(N, {
      numero: N, token: 'segreto', creato: giorni(-9).toISOString(), stato: 'consegnato', pagato: true, cliente: { nome: 'Maria Rossi', email: 'maria@example.com' }, spedizione: {}, fatturazione: {},
      righe: [{ id: 'reformer~acero', titolo: 'Reformer – Acero', quantita: 1 }, { id: 'reformer~rovere', titolo: 'Reformer – Rovere', quantita: 1 }, { titolo: 'Voce senza scheda', quantita: 1 }],
      totali: {}, storico: [], stripe: {}, ...extra,
    });
  let ip = 0;
  const scrivi = async (corpo: Record<string, unknown> = {}, q = `n=${N}&t=segreto`) => {
    const r = await recensioni(new Request(`https://x/api/recensioni?${q}`, { method: 'POST', body: JSON.stringify({ prodotto: 'reformer', voto: 2, testo: 'Buono ma arrivato tardi.', nome: 'Maria R.', ...corpo }) }), { ip: `9.9.9.${++ip}` });
    return { status: r.status, dati: await r.json() };
  };
  const pubbliche = async () => (await recensioni(new Request('https://x/api/recensioni?prodotto=reformer'))).json();
  const id = `reformer__${N}`;

  it('solo per ordini pagati e consegnati, con le credenziali giuste, una per prodotto', async () => {
    metti({ stato: 'spedito' });
    expect((await scrivi()).status).toBe(409);
    metti();
    expect((await scrivi({}, `n=${N}&t=sbagliato`)).status).toBe(404);
    expect((await scrivi({ prodotto: 'altro' })).status).toBe(409);
    expect((await scrivi({ voto: 6 })).status).toBe(400);
    expect((await scrivi({ testo: 'ok' })).status).toBe(400);
    const { status, dati } = await scrivi();
    expect(status).toBe(200);
    // le due finiture sono lo stesso prodotto
    expect(dati.recensibili).toHaveLength(1);
    expect((await scrivi()).status).toBe(409);
    expect(email[0]).toMatchObject({ a: 'papa@example.com' });
    const vista = await (await ordine(new Request(`https://x/api/ordine?n=${N}&e=maria@example.com`), { ip: '8.8.8.8' })).json();
    expect(vista.recensibili[0].recensione).toMatchObject({ stato: 'in_attesa', voto: 2 });
  });

  it('esce sul sito solo dopo la pubblicazione, senza numero d’ordine né email', async () => {
    metti();
    await scrivi();
    expect(await pubbliche()).toEqual({ totale: 0, media: null, recensioni: [] });
    await pannello({ azione: 'recensione-aggiorna', id, stato: 'pubblicata', risposta: 'Ci scusiamo.' });
    const d = await pubbliche();
    expect(d).toMatchObject({ totale: 1, media: 2, recensioni: [{ nome: 'Maria R.', voto: 2, risposta: 'Ci scusiamo.' }] });
    expect(JSON.stringify(d)).not.toMatch(/FG-|maria@|Rossi/);
  });

  it('si rifiuta solo per uno dei motivi ammessi, e solo dal titolare', async () => {
    metti();
    await scrivi();
    expect((await pannello({ azione: 'recensione-aggiorna', id, stato: 'rifiutata', motivo: 'voto basso' })).status).toBe(400);
    expect((await pannello({ azione: 'recensione-aggiorna', id, stato: 'rifiutata', motivo: 'dati' })).dati.stato).toBe('rifiutata');
    expect((await pubbliche()).totale).toBe(0);
    const { puo } = await import('../server/lib/collaboratori');
    const collaboratore = { id: 'x', nome: 'x', ruolo: 'collaboratore' } as Parameters<typeof puo>[0];
    for (const a of ['recensioni-elenco', 'recensione-aggiorna', 'recensione-elimina']) expect(puo(collaboratore, a)).toBe(false);
    await pannello({ azione: 'recensione-elimina', id });
    expect(archivio('recensioni').size).toBe(0);
  });
});
