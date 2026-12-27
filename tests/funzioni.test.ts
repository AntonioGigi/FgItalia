import { beforeEach, describe, expect, it, vi } from 'vitest';

// ——— finti servizi esterni: archivio dati, Stripe, Brevo e sito pubblicato ———
const archivi = new Map<string, Map<string, unknown>>();
vi.mock('../server/lib/archivio', () => ({
  getStore: ({ name }: { name: string }) => {
    if (!archivi.has(name)) archivi.set(name, new Map());
    const a = archivi.get(name)!;
    return {
      get: async (k: string) => a.get(k) ?? null,
      set: async (k: string, v: unknown) => void a.set(k, v),
      setJSON: async (k: string, v: unknown) => void a.set(k, structuredClone(v)),
      delete: async (k: string) => void a.delete(k),
      list: async () => ({ blobs: [...a.keys()].map((key) => ({ key })) }),
    };
  },
}));

const sessioniCreate: Record<string, unknown>[] = [];
let eventoWebhook: unknown;
vi.mock('../server/lib/stripe', () => ({
  stripe: () => ({
    checkout: {
      sessions: {
        create: async (p: Record<string, unknown>) => (sessioniCreate.push(p), { url: 'https://checkout.stripe.com/c/pay/prova' }),
        listLineItems: async () => ({
          data: [
            {
              description: 'Crema conduttrice',
              quantity: 2,
              amount_total: 3002,
              price: { unit_amount: 1501, product: { metadata: { id: 'crema' } } },
            },
          ],
        }),
      },
    },
    webhooks: {
      constructEventAsync: async (_corpo: string, firma: string) => {
        if (firma !== 'firma-buona') throw new Error('firma');
        return eventoWebhook;
      },
    },
  }),
}));

let corsiPubblicati: unknown[] = [];
let promozioniPubblicate: unknown[] = [];
const emailInviate: { percorso: string; corpo: Record<string, any> }[] = [];
const catalogo = {
  negozioAttivo: true,
  spedizione: { costo: 9.9, gratisDa: 150 },
  prodotti: {
    crema: { titolo: 'Crema conduttrice', prezzo: 12.3, disponibilita: 'disponibile', immagine: '/uploads/prodotti/crema.webp' },
    finita: { titolo: 'Finita', prezzo: 5, disponibilita: 'esaurito' },
  },
};
let sitoProtetto = false;
vi.stubGlobal('fetch', async (url: string, opzioni?: RequestInit) => {
  if (url.endsWith('/api/catalogo.json')) {
    // sito protetto da password: senza le credenziali del visitatore risponde 401
    const intestazioni = new Headers(opzioni?.headers);
    if (sitoProtetto && intestazioni.get('cookie') !== 'nf_jwt=visitatore') return new Response('', { status: 401 });
    return new Response(JSON.stringify(catalogo));
  }
  if (url.endsWith('/api/corsi.json')) return new Response(JSON.stringify(corsiPubblicati));
  if (url.endsWith('/api/promozioni.json')) return new Response(JSON.stringify(promozioniPubblicate));
  if (url.startsWith('https://api.brevo.com/v3')) {
    emailInviate.push({ percorso: url.slice(24), corpo: JSON.parse(String(opzioni?.body)) });
    return new Response(JSON.stringify({ id: 7 }), { status: 201 });
  }
  throw new Error(`fetch inatteso: ${url}`);
});

Object.assign(process.env, {
  URL: 'https://www.fgitalia.it',
  STRIPE_SECRET_KEY: 'sk_test',
  STRIPE_WEBHOOK_SECRET: 'whsec',
  BREVO_API_KEY: 'brevo',
  BREVO_LISTA_ID: '3',
  EMAIL_MITTENTE: 'ordini@fgitalia.it',
  EMAIL_NOTIFICHE: 'papa@example.com',
  ADMIN_PASSWORD: 'una-password-lunga',
});

const { default: checkout } = await import('../server/funzioni/checkout.mts');
const { default: webhook } = await import('../server/funzioni/stripe-webhook.mts');
const { default: statoOrdine } = await import('../server/funzioni/ordine.mts');
const { default: gestione } = await import('../server/funzioni/gestione-ordini.mts');
const { default: iscrizione } = await import('../server/funzioni/iscrizione.mts');
const { default: dopoPubblicazione } = await import('../server/funzioni/annunci.mts');
const { creaGettone, gettoneValido } = await import('../server/lib/accesso');
const { nuovoNumeroOrdine, numeroValido, recedibile } = await import('../server/lib/ordini');

const post = (url: string, corpo: unknown, intestazioni: Record<string, string> = {}) =>
  new Request(url, { method: 'POST', body: JSON.stringify(corpo), headers: intestazioni });

beforeEach(() => {
  archivi.clear();
  sessioniCreate.length = 0;
  emailInviate.length = 0;
});

describe('checkout', () => {
  it('ricalcola i prezzi dal catalogo e ignora prodotti esauriti o prezzi inviati dal browser', async () => {
    const r = await checkout(
      post('https://x/api/checkout', {
        carrello: [
          { id: 'crema', quantita: 2, prezzo: 0.01 },
          { id: 'finita', quantita: 1 },
        ],
      }),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ url: 'https://checkout.stripe.com/c/pay/prova' });
    const s = sessioniCreate[0] as any;
    expect(s.line_items).toHaveLength(1);
    expect(s.line_items[0].price_data.unit_amount).toBe(1501);
    expect(s.line_items[0].quantity).toBe(2);
    expect(s.shipping_options[0].shipping_rate_data.fixed_amount.amount).toBe(990);
    expect(numeroValido(s.client_reference_id)).toBe(true);
    expect(s.success_url).toContain(`n=${s.client_reference_id}`);
  });

  it('legge il catalogo anche con il sito protetto da password, usando le credenziali del visitatore', async () => {
    sitoProtetto = true;
    try {
      const r = await checkout(post('https://x/api/checkout', { carrello: [{ id: 'crema', quantita: 1 }] }, { cookie: 'nf_jwt=visitatore' }));
      expect(r.status).toBe(200);
      expect(sessioniCreate).toHaveLength(1);
    } finally {
      sitoProtetto = false;
    }
  });

  it('rifiuta un carrello vuoto', async () => {
    const r = await checkout(post('https://x/api/checkout', { carrello: [{ id: 'finita', quantita: 1 }] }));
    expect(r.status).toBe(400);
    expect(sessioniCreate).toHaveLength(0);
  });
});

describe('webhook Stripe → ordine → stato per il cliente → pannello', () => {
  const numero = 'FG-261026-AB2C';
  const sessione = {
    id: 'cs_test_1',
    client_reference_id: numero,
    metadata: { numero, token: 'tok-segreto' },
    payment_status: 'paid',
    payment_intent: 'pi_1',
    amount_subtotal: 3002,
    amount_total: 3992,
    shipping_cost: { amount_total: 990 },
    customer_details: {
      name: 'Mario Rossi',
      email: 'Mario@Example.com',
      phone: '+39 333 1234567',
      address: { line1: 'Via Roma 1', city: 'Catania', postal_code: '95100', state: 'CT', country: 'IT' },
      tax_ids: [{ type: 'eu_vat', value: 'IT01234567890' }],
    },
    collected_information: {
      shipping_details: { name: 'Studio Rossi', address: { line1: 'Via Etnea 10', city: 'Catania', postal_code: '95100', state: 'CT', country: 'IT' } },
    },
    custom_fields: [{ key: 'sdi_pec', text: { value: 'M5UXCR1' } }],
  };

  it('rifiuta firme non valide', async () => {
    eventoWebhook = { type: 'checkout.session.completed', data: { object: sessione } };
    const r = await webhook(post('https://x/api/stripe-webhook', {}, { 'stripe-signature': 'falsa' }));
    expect(r.status).toBe(400);
  });

  it('flusso completo', async () => {
    eventoWebhook = { type: 'checkout.session.completed', data: { object: sessione } };
    const firma = { 'stripe-signature': 'firma-buona' };
    expect((await webhook(post('https://x/api/stripe-webhook', {}, firma))).status).toBe(200);

    // email a FGItalia e al cliente
    const destinatari = emailInviate.map((e) => e.corpo.to[0].email);
    expect(destinatari).toEqual(['papa@example.com', 'Mario@Example.com']);
    expect(emailInviate[0].corpo.subject).toContain(numero);
    expect(emailInviate[0].corpo.htmlContent).toContain('M5UXCR1');
    expect(emailInviate[0].corpo.htmlContent).toContain('IT01234567890');
    expect(emailInviate[1].corpo.htmlContent).toContain('t=tok-segreto');

    // Stripe può ripetere l'evento: niente ordini o email doppie
    await webhook(post('https://x/api/stripe-webhook', {}, firma));
    expect(emailInviate).toHaveLength(2);

    // il cliente vede lo stato col link o con numero + email (senza distinguere maiuscole)
    const conLink = await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=tok-segreto`));
    expect((await conLink.json()).statoTesto).toBe('Ricevuto');
    expect((await statoOrdine(new Request(`https://x/api/ordine?n=${numero.toLowerCase()}&e=mario@example.com`))).status).toBe(200);
    const copiato = encodeURIComponent(` ${numero.toLowerCase().replace(/-/g, ' – ')} `);
    expect((await statoOrdine(new Request(`https://x/api/ordine?n=${copiato}&e=mario@example.com`))).status).toBe(200);
    expect((await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=sbagliato`))).status).toBe(404);
    expect((await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&e=altro@example.com`))).status).toBe(404);
    const vista = await (await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=tok-segreto`))).json();
    expect(vista).not.toHaveProperty('cliente');
    expect(vista).not.toHaveProperty('token');

    // pannello: serve la password
    expect((await gestione(post('https://x/api/gestione-ordini', { azione: 'elenco' }))).status).toBe(401);
    const { gettone } = await (await gestione(post('https://x/api/gestione-ordini', { azione: 'accedi', password: 'una-password-lunga' }))).json();
    const auth = { authorization: `Bearer ${gettone}` };
    const elenco = await (await gestione(post('https://x/api/gestione-ordini', { azione: 'elenco' }, auth))).json();
    expect(elenco).toHaveLength(1);
    expect(elenco[0].spedizione.via).toBe('Via Etnea 10');
    expect(elenco[0].fatturazione.via).toBe('Via Roma 1');
    expect(elenco[0].righe[0]).toMatchObject({ id: 'crema', quantita: 2, totaleCent: 3002 });

    // spedito con tracking: il cliente riceve l'email e lo vede nella pagina
    emailInviate.length = 0;
    const agg = await gestione(
      post('https://x/api/gestione-ordini', { azione: 'aggiorna', numero, stato: 'spedito', corriere: 'BRT', tracking: '123456' }, auth),
    );
    expect((await agg.json()).emailInviata).toBe(true);
    expect(emailInviate[0].corpo.to[0].email).toBe('Mario@Example.com');
    expect(emailInviate[0].corpo.htmlContent).toContain('123456');

    // un link non http non finisce nell'email
    emailInviate.length = 0;
    await gestione(post('https://x/api/gestione-ordini', { azione: 'aggiorna', numero, stato: 'spedito', link: 'javascript:alert(1)' }, auth));
    expect(emailInviate[0].corpo.htmlContent).not.toContain('javascript:');
    const dopo = await (await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=tok-segreto`))).json();
    expect(dopo.stato).toBe('spedito');
    expect(dopo.consegna).toEqual({});
    expect(dopo.storico.map((s: { stato: string }) => s.stato)).toEqual(['ricevuto', 'spedito', 'spedito']);
  });

  it('recesso del consumatore: registrato una volta sola, con ricevuta al cliente e avviso a FGItalia', async () => {
    const firma = { 'stripe-signature': 'firma-buona' };
    const privato = { ...sessione, customer_details: { ...sessione.customer_details, tax_ids: [] } };
    eventoWebhook = { type: 'checkout.session.completed', data: { object: privato } };
    await webhook(post('https://x/api/stripe-webhook', {}, firma));
    expect(emailInviate[1].corpo.htmlContent).toContain('recedi dal contratto qui');
    emailInviate.length = 0;

    const indirizzo = `https://x/api/ordine?n=${numero}&t=tok-segreto`;
    expect((await (await statoOrdine(new Request(indirizzo))).json()).recedibile).toBe(true);
    const dati = { nome: 'Mario Rossi', righe: [0], nota: '<b>ciao</b>' };
    expect((await statoOrdine(post(`https://x/api/ordine?n=${numero}&t=sbagliato`, dati))).status).toBe(404);
    expect((await statoOrdine(post(indirizzo, { ...dati, nome: ' ' }))).status).toBe(400);
    expect((await statoOrdine(post(indirizzo, { ...dati, righe: [9] }))).status).toBe(400);
    expect(emailInviate).toHaveLength(0);

    const vista = await (await statoOrdine(post(indirizzo, dati))).json();
    expect(vista).toMatchObject({ recedibile: false, recesso: { ricevuta: true, nome: 'Mario Rossi', prodotti: [{ quantita: 2 }] } });
    expect(emailInviate.map((e) => e.corpo.to[0].email).sort()).toEqual(['Mario@Example.com', 'papa@example.com']);
    const ricevuta = emailInviate.find((e) => e.corpo.to[0].email === 'Mario@Example.com')!.corpo.htmlContent;
    expect(ricevuta).toContain('Recesso inviato il');
    expect(ricevuta).not.toContain('<b>ciao</b>');

    // doppio invio: nessuna email in più
    expect((await statoOrdine(post(indirizzo, dati))).status).toBe(200);
    expect(emailInviate).toHaveLength(2);
  });

  it('recesso online non disponibile per chi compra con partita IVA', async () => {
    eventoWebhook = { type: 'checkout.session.completed', data: { object: sessione } };
    await webhook(post('https://x/api/stripe-webhook', {}, { 'stripe-signature': 'firma-buona' }));
    expect(emailInviate[1].corpo.htmlContent).not.toContain('recedi dal contratto qui');
    const r = await statoOrdine(post(`https://x/api/ordine?n=${numero}&t=tok-segreto`, { nome: 'Mario', righe: [0] }));
    expect(r.status).toBe(409);
  });

  it('il recesso scade dopo la consegna, non prima', () => {
    const giorno = 86_400_000;
    const ora = Date.parse('2026-12-01T10:00:00Z');
    const ordine = (stato: string, storico: { stato: string; data: string }[]) =>
      ({ pagato: true, stato, fatturazione: {}, storico }) as unknown as Parameters<typeof recedibile>[0];
    const consegnato = ordine('consegnato', [{ stato: 'consegnato', data: new Date(ora).toISOString() }]);
    expect(recedibile(consegnato, ora + 14 * giorno)).toBe(true);
    expect(recedibile(consegnato, ora + 19 * giorno)).toBe(false);
    expect(recedibile(ordine('spedito', []), ora + 90 * giorno)).toBe(true);
    expect(recedibile(ordine('annullato', []), ora)).toBe(false);
  });

  it('pagamenti differiti: prima in attesa, poi ricevuto', async () => {
    const differita = { ...sessione, payment_status: 'unpaid' };
    const firma = { 'stripe-signature': 'firma-buona' };
    eventoWebhook = { type: 'checkout.session.completed', data: { object: differita } };
    await webhook(post('https://x/api/stripe-webhook', {}, firma));
    let o = await (await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=tok-segreto`))).json();
    expect(o.stato).toBe('in_attesa_pagamento');
    eventoWebhook = { type: 'checkout.session.async_payment_succeeded', data: { object: differita } };
    await webhook(post('https://x/api/stripe-webhook', {}, firma));
    o = await (await statoOrdine(new Request(`https://x/api/ordine?n=${numero}&t=tok-segreto`))).json();
    expect(o.stato).toBe('ricevuto');
    expect(o.pagato).toBe(true);
  });
});

describe('accesso al pannello', () => {
  it('password errata', async () => {
    const r = await gestione(post('https://x/api/gestione-ordini', { azione: 'accedi', password: 'no' }));
    expect(r.status).toBe(401);
  }, 5000);

  it('gettone scaduto o firmato con un’altra password', () => {
    const g = creaGettone('pw', 0);
    expect(gettoneValido(g, 'pw', 1000)).toBe(true);
    expect(gettoneValido(g, 'pw', 31 * 24 * 3600 * 1000)).toBe(false);
    expect(gettoneValido(g, 'altra', 1000)).toBe(false);
    expect(gettoneValido('spazzatura', 'pw')).toBe(false);
  });
});

describe('numero ordine', () => {
  it('formato', () => {
    const n = nuovoNumeroOrdine(new Date('2026-10-26T10:00:00Z'));
    expect(n).toMatch(/^FG-261026-[A-Z2-9]{4}$/);
    expect(numeroValido(n)).toBe(true);
    expect(numeroValido('../segreti')).toBe(false);
  });
});

describe('iscrizione agli avvisi', () => {
  const modulo = (campi: Record<string, string>) => {
    const f = new FormData();
    for (const [k, v] of Object.entries(campi)) f.set(k, v);
    return new Request('https://x/api/iscrizione', { method: 'POST', body: f });
  };

  it('doppia conferma: prima l’email con il link, poi il contatto entra nella lista Brevo', async () => {
    process.env.SESSION_SECRET = 'segreto-di-prova-per-le-iscrizioni';
    try {
      const r = await iscrizione(modulo({ email: ' Anna@Example.com ', nome: 'Anna', privacy: 'on' }));
      expect(await r.json()).toEqual({ ok: true, conferma: true });
      expect(emailInviate.map((e) => e.percorso)).toEqual(['/smtp/email']);
      const link = String(emailInviate[0].corpo.htmlContent).match(/href="([^"]*api\/iscrizione\?t=[^"]+)"/)![1].replace(/&amp;/g, '&');

      // un link manomesso non iscrive nessuno
      const falso = await iscrizione(new Request(link.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'))));
      expect(falso.headers.get('location')).toContain('esito=scaduto');
      expect(emailInviate.filter((e) => e.percorso === '/contacts')).toHaveLength(0);

      const conferma = await iscrizione(new Request(link));
      expect(conferma.status).toBe(303);
      expect(conferma.headers.get('location')).toMatch(/\/iscrizione-confermata\/$/);
      expect(emailInviate.find((e) => e.percorso === '/contacts')).toMatchObject({ corpo: { email: 'anna@example.com', listIds: [3] } });
    } finally {
      delete process.env.SESSION_SECRET;
    }
  });

  it('il link di conferma scade dopo 7 giorni', async () => {
    const { creaGettoneIscrizione, leggiGettoneIscrizione } = await import('../server/funzioni/iscrizione.mts');
    const g = creaGettoneIscrizione('anna@example.com', 'Anna', 'chiave', 0);
    expect(leggiGettoneIscrizione(g, 'chiave', 6 * 86_400_000)).toEqual({ email: 'anna@example.com', nome: 'Anna' });
    expect(leggiGettoneIscrizione(g, 'chiave', 8 * 86_400_000)).toBeNull();
    expect(leggiGettoneIscrizione(g, 'altra-chiave', 0)).toBeNull();
  });

  it('richiede consenso ed email valida, ignora i bot', async () => {
    expect((await iscrizione(modulo({ email: 'anna@example.com' }))).status).toBe(400);
    expect((await iscrizione(modulo({ email: 'non-email', privacy: 'on' }))).status).toBe(400);
    expect((await iscrizione(modulo({ email: 'bot@example.com', privacy: 'on', 'sito-web': 'x' }))).status).toBe(200);
    expect(emailInviate).toHaveLength(0);
  });
});

describe('avviso automatico dei nuovi corsi', () => {
  it('annuncia ogni corso una sola volta e rispetta la spunta "avvisa"', async () => {
    corsiPubblicati = [
      { id: 'kinesio', titolo: 'Kinesio <taping>', data: '2026-12-05', riassunto: 'Teoria e pratica', avvisaIscritti: true },
      { id: 'privato', titolo: 'Interno', data: '2026-12-10', riassunto: '-', avvisaIscritti: false },
    ];
    await dopoPubblicazione();
    expect(emailInviate.map((e) => e.percorso)).toEqual(['/emailCampaigns', '/emailCampaigns/7/sendNow']);
    const campagna = emailInviate[0].corpo;
    expect(campagna.recipients).toEqual({ listIds: [3] });
    expect(campagna.htmlContent).toContain('Kinesio &lt;taping&gt;');
    expect(campagna.htmlContent).toContain('{{ unsubscribe }}');
    expect(campagna.htmlContent).toContain('sabato 5 dicembre 2026');

    emailInviate.length = 0;
    await dopoPubblicazione();
    expect(emailInviate).toHaveLength(0);
  });
  it('annuncia una volta sola le promozioni con "Avvisa gli iscritti"', async () => {
    corsiPubblicati = [];
    promozioniPubblicate = [
      { id: 'black-friday:15:2026-11-27', titolo: 'Black Friday', sconto: 15, al: '2026-11-30', avvisaIscritti: true },
      { id: 'silenziosa:5:2026-11-01', titolo: 'Silenziosa', sconto: 5, avvisaIscritti: false },
    ];
    await dopoPubblicazione();
    expect(emailInviate.map((e) => e.percorso)).toEqual(['/emailCampaigns', '/emailCampaigns/7/sendNow']);
    const campagna = emailInviate[0].corpo;
    expect(campagna.subject).toBe('Black Friday: -15% fino al 30 novembre 2026');
    expect(campagna.htmlContent).toContain('/offerte/');

    emailInviate.length = 0;
    await dopoPubblicazione();
    expect(emailInviate).toHaveLength(0);
    promozioniPubblicate = [];
  });
});
