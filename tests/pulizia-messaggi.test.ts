import { beforeEach, describe, expect, it, vi } from 'vitest';

const archivi = new Map<string, Map<string, unknown>>();
const archivio = (name: string) => archivi.get(name) ?? archivi.set(name, new Map()).get(name)!;
vi.mock('../server/lib/archivio', () => ({
  getStore: ({ name }: { name: string }) => ({
    get: async (k: string) => archivio(name).get(k) ?? null,
    setJSON: async (k: string, v: unknown) => void archivio(name).set(k, structuredClone(v)),
    delete: async (k: string) => void archivio(name).delete(k),
    list: async () => ({ blobs: [...archivio(name).keys()].map((key) => ({ key })) }),
  }),
}));
const { default: pulizia } = await import('../server/funzioni/pulizia-messaggi.mts');
const { nuovoIdMessaggio } = await import('../server/lib/messaggi');

const mesiFa = (mesi: number, giorni = 0) => {
  const d = new Date();
  d.setMonth(d.getMonth() - mesi);
  d.setDate(d.getDate() - giorni);
  return d;
};
const messaggio = (email: string, quando: Date) => {
  const id = nuovoIdMessaggio(quando);
  archivio('messaggi').set(id, { id, email, nome: email, ricevuto: quando.toISOString() });
  return id;
};
const avvia = async () => (await (await pulizia()).json()).cancellati;

beforeEach(() => archivi.clear());

describe('cancellazione dei messaggi dopo 24 mesi', () => {
  it('cancella solo quelli oltre i 24 mesi e lascia una traccia senza nomi', async () => {
    messaggio('vecchio@example.com', mesiFa(24, 2));
    const resta = messaggio('quasi@example.com', mesiFa(23, 20));
    expect(await avvia()).toBe(1);
    expect([...archivio('messaggi').keys()]).toEqual([resta]);
    const registro = JSON.stringify([...archivio('registro-attivita').values()]);
    expect(registro).toContain('1 oltre i 24 mesi');
    expect(registro).not.toContain('vecchio@');
    expect(await avvia()).toBe(0);
  });

  it('conta dall’ultimo contatto: messaggi, ordini, preventivi e assistenza recenti', async () => {
    const recente = mesiFa(2).toISOString();
    for (const nome of ['scrive', 'ordina', 'preventivo', 'assistito', 'sparito']) messaggio(`${nome}@example.com`, mesiFa(30));
    messaggio('Scrive@Example.com', mesiFa(1));
    archivio('ordini').set('o1', { creato: recente, cliente: { email: 'ordina@example.com' } });
    archivio('ordini').set('o2', { creato: mesiFa(29).toISOString(), cliente: { email: 'sparito@example.com' } });
    archivio('preventivi').set('p1', { creato: mesiFa(30).toISOString(), modificato: recente, cliente: { email: 'preventivo@example.com' } });
    archivio('assistenza').set('a1', { aggiornato: recente, stato: 'chiusa', cliente: { email: 'assistito@example.com' } });
    expect(await avvia()).toBe(1);
    expect(archivio('messaggi').size).toBe(5);
    expect(archivio('ordini').size).toBe(2);
  });

  it('non tocca chiavi che non sono messaggi', async () => {
    archivio('messaggi').set('altro', {});
    expect(await avvia()).toBe(0);
    expect(archivio('messaggi').size).toBe(1);
  });
});
