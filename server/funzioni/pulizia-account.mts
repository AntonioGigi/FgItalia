import type { Config } from '../lib/tipi';
import { elencoClienti, eliminaCliente, emailVerificata, indiceOrdini } from '../lib/clienti';
import { registra } from '../lib/collaboratori';
import { elencoOrdini } from '../lib/ordini';

/**
 * Ogni giorno cancella gli account mai confermati oltre la scadenza (GIORNI_CONFERMA) e mai usati. Resta chi ha
 * ordinato da collegato, salvato apparecchiature, preventivi o richieste, e chi si era registrato prima della conferma.
 */
export default async () => {
  const adesso = new Date().toISOString();
  const scaduti = (await elencoClienti()).filter(
    (c) =>
      c.confermaEntro && c.confermaEntro < adesso && !emailVerificata(c) && !c.preventivi.length && !c.assistenza.length && !c.dispositivi.length,
  );
  let cancellati = 0;
  if (scaduti.length) {
    const conOrdini = new Set((await elencoOrdini()).map((o) => o.account));
    for (const c of scaduti) {
      if (conOrdini.has(c.id)) continue;
      await eliminaCliente(c);
      await indiceOrdini().delete(c.id); // si ricostruisce se il titolare dell'email apre il suo account
      cancellati++;
    }
    // nel registro solo il numero, mai nomi o email
    if (cancellati)
      await registra({ id: 'sistema', nome: 'Pulizia automatica', ruolo: 'admin' } as Parameters<typeof registra>[0], 'Account mai confermati cancellati', String(cancellati));
  }
  return new Response(JSON.stringify({ cancellati }), { headers: { 'Content-Type': 'application/json' } });
};

// ogni giorno alle 7:00 UTC, insieme alle altre pulizie
export const config: Config = { schedule: '0 7 * * *' };
