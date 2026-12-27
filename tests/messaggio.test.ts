import { beforeEach, describe, expect, it, vi } from 'vitest';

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
const email: Record<string, any>[] = [];
vi.stubGlobal('fetch', async (_u: string, o?: RequestInit) => (email.push(JSON.parse(String(o?.body))), new Response('{}', { status: 201 })));
Object.assign(process.env, { URL: 'https://www.fgitalia.it', BREVO_API_KEY: 'x', EMAIL_MITTENTE: 'commerciale@fgitalia.it', EMAIL_NOTIFICHE: 'papa@example.com' });
const { default: messaggio } = await import('../server/funzioni/messaggio.mts');

const invia = (campi: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(campi)) f.set(k, v);
  return messaggio(new Request('https://www.fgitalia.it/api/messaggio', { method: 'POST', body: f, headers: { 'cf-connecting-ip': '1.2.3.4' } }));
};

beforeEach(() => {
  archivi.clear();
  email.length = 0;
});

describe('moduli del sito', () => {
  it('la richiesta di dimostrazione arriva nei Messaggi e per email, anche senza note', async () => {
    const r = await invia({
      'form-name': 'dimostrazione',
      prodotto: 'BACK 4 TX',
      nome: 'Anna Fisio',
      email: 'anna@example.com',
      dove: 'Nel mio studio',
      indirizzo: 'Via Etnea 10',
      cap: '95100',
      citta: 'Catania',
      provincia: 'ct',
      posizione: '37.502669,15.087269',
      giorno: '2026-12-10',
      fascia: 'Mattina',
      privacy: 'on',
    });
    expect(r.headers.get('location')).toBe('https://www.fgitalia.it/grazie/?dimostrazione=1');
    const [salvato] = [...archivi.get('messaggi')!.values()] as any[];
    expect(salvato.tipo).toBe('dimostrazione');
    expect(salvato.dettagli).toContainEqual({ etichetta: 'Apparecchiatura', valore: 'BACK 4 TX' });
    expect(salvato.dettagli).toContainEqual({ etichetta: 'Indirizzo', valore: 'Via Etnea 10, 95100 Catania (CT)' });
    expect(salvato.dettagli).toContainEqual({ etichetta: 'Posizione', valore: '37.502669,15.087269' });
    expect(email[0].subject).toBe('Richiesta di dimostrazione da Anna Fisio');
    expect(email[0].htmlContent).toContain('https://www.google.com/maps/search/?api=1&amp;query=37.502669%2C15.087269');
    expect(email[0].replyTo.email).toBe('anna@example.com');
  });

  it('la richiesta di preventivo vuole il messaggio', async () => {
    const r = await invia({ 'form-name': 'preventivo', nome: 'Anna', email: 'anna@example.com', privacy: 'on' });
    expect(r.headers.get('location')).toContain('/contatti/');
    expect(archivi.get('messaggi')?.size ?? 0).toBe(0);
  });

  const privato = { 'form-name': 'privato', nome: 'Mario', contatto: '333 123 4567', messaggio: 'Vorrei informazioni', privacy: 'on' };

  it('un privato può lasciare solo il telefono: arriva come "privato" e la risposta è JSON', async () => {
    const r = await invia(privato);
    expect(await r.json()).toEqual({ ok: true });
    const [m] = [...archivi.get('messaggi')!.values()] as any[];
    expect(m).toMatchObject({ tipo: 'privato', email: '', telefono: '333 123 4567', testo: 'Vorrei informazioni' });
    expect(email[0].subject).toBe('Richiesta di un privato da Mario');
    expect(email[0].htmlContent).toContain('va richiamato');
    expect(email[0].htmlContent).not.toContain('mailto:');
  });

  it('un privato può lasciare solo l’email: si risponde direttamente', async () => {
    await invia({ ...privato, contatto: 'Mario@Example.com' });
    const [m] = [...archivi.get('messaggi')!.values()] as any[];
    expect(m.email).toBe('mario@example.com');
    expect(m.telefono).toBeUndefined();
    expect(email[0].replyTo.email).toBe('mario@example.com');
  });

  it('richiesta di un privato con dati mancanti o sbagliati: spiega cosa correggere e non salva', async () => {
    for (const sbagliato of [{ contatto: 'boh' }, { contatto: 'mario@' }, { nome: '' }, { messaggio: ' ' }, { privacy: '' }]) {
      const r = await invia({ ...privato, ...sbagliato });
      expect(r.status).toBe(400);
      expect((await r.json()).errore).toBeTruthy();
    }
    expect(archivi.get('messaggi')?.size ?? 0).toBe(0);
  });
});
