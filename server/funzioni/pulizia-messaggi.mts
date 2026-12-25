import type { Config } from '../lib/tipi';
import { registra } from '../lib/collaboratori';
import { archivioMessaggi, idMessaggioValido, type Messaggio } from '../lib/messaggi';
import { elencoOrdini } from '../lib/ordini';
import { elencoPreventivi, elencoRichieste } from '../lib/pratiche';

/** Quanto teniamo i messaggi dei moduli del sito: è scritto nella pagina privacy, vanno cambiati insieme */
export const MESI_MESSAGGI = 24;

/**
 * Ogni giorno cancella i messaggi dei moduli (preventivi, corsi, dimostrazioni) passati 24 mesi dall'ultimo
 * contatto: se la stessa persona ha scritto, ordinato, ricevuto un preventivo o chiesto assistenza più di
 * recente, il messaggio resta. Ordini, fatture e preventivi non si toccano.
 */
export default async () => {
  const limite = new Date();
  limite.setMonth(limite.getMonth() - MESI_MESSAGGI);
  const soglia = limite.toISOString();
  // la data è all'inizio della chiave: quasi sempre non c'è nulla di vecchio e si finisce qui
  const sogliaChiave = soglia.replace(/[-:.TZ]/g, '').slice(0, 14);
  const archivio = archivioMessaggi();
  const chiavi = (await archivio.list()).blobs.map((b) => b.key).filter(idMessaggioValido);
  const vecchie = chiavi.filter((k) => k.slice(0, 14) < sogliaChiave);
  let cancellati = 0;
  if (vecchie.length) {
    const recenti = chiavi.filter((k) => k.slice(0, 14) >= sogliaChiave);
    const [messaggi, ordini, preventivi, assistenza] = await Promise.all([
      Promise.all(recenti.map((k) => archivio.get(k, { type: 'json' }) as Promise<Messaggio | null>)),
      elencoOrdini(),
      elencoPreventivi(),
      elencoRichieste(),
    ]);
    const minuscola = (email?: string) => email?.trim().toLowerCase() ?? '';
    const inContatto = new Set(
      [
        ...messaggi.map((m) => m?.email),
        ...ordini.filter((o) => o.creato >= soglia).map((o) => o.cliente.email),
        ...preventivi.filter((p) => (p.modificato ?? p.creato) >= soglia).map((p) => p.cliente.email),
        ...assistenza.filter((r) => r.aggiornato >= soglia).map((r) => r.cliente.email),
      ].map(minuscola),
    );
    for (const k of vecchie) {
      const m = (await archivio.get(k, { type: 'json' })) as Messaggio | null;
      const email = minuscola(m?.email);
      if (email && inContatto.has(email)) continue;
      await archivio.delete(k);
      cancellati++;
    }
    // nel registro solo il numero: niente nomi, altrimenti i dati resterebbero lì
    if (cancellati)
      await registra({ id: 'sistema', nome: 'Pulizia automatica', ruolo: 'admin' } as Parameters<typeof registra>[0], 'Messaggi vecchi cancellati', `${cancellati} oltre i ${MESI_MESSAGGI} mesi`);
  }
  return new Response(JSON.stringify({ cancellati }), { headers: { 'Content-Type': 'application/json' } });
};

// ogni giorno alle 7:00 UTC, insieme ai promemoria di manutenzione
export const config: Config = { schedule: '0 7 * * *' };
