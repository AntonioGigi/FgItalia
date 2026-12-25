import type { Config } from '../lib/tipi';
import { urlSito } from '../lib/ambiente';
import { pdfPreventivo } from '../lib/documenti';
import { emailNegozio, emailPreventiviInScadenza, emailPromemoriaPreventivo, inviaEmail } from '../lib/email';
import { elencoOrdini } from '../lib/ordini';
import { archivioPreventivi, daRicordare, elencoPreventivi, speditoAlCliente, type Preventivo } from '../lib/pratiche';

/**
 * Ogni mattina cerca i preventivi che stanno per scadere (di solito 5 giorni prima): manda un promemoria al
 * cliente, una volta sola per scadenza, e un'email di riepilogo al negozio con chi conviene chiamare.
 * Al cliente non scrive se il preventivo è accettato o annullato, se il promemoria è spento, se non gli era
 * mai stato mandato o se nel frattempo ha ordinato.
 */
export default async () => {
  const oggi = new Date().toISOString().slice(0, 10);
  const inScadenza = (await elencoPreventivi()).filter((p) => daRicordare(p, oggi));
  const riepilogo: { p: Preventivo; esito: string }[] = [];
  let inviati = 0;

  const ordini = inScadenza.length ? (await elencoOrdini()).filter((o) => o.pagato && o.stato !== 'annullato') : [];
  for (const letto of inScadenza) {
    try {
      const haOrdinato = ordini.some((o) => o.creato > letto.creato && o.cliente.email.toLowerCase() === letto.cliente.email.toLowerCase());
      let esito: string;
      if (haOrdinato) esito = 'Ha già fatto un ordine: niente promemoria';
      else if (letto.promemoria === false) esito = 'Promemoria spento: nessuna email';
      else if (!speditoAlCliente(letto)) esito = 'Mai inviato per email dal pannello: conviene chiamare';
      else {
        const pdf = await pdfPreventivo(letto, urlSito());
        await inviaEmail(
          { email: letto.cliente.email, nome: letto.cliente.nome },
          emailPromemoriaPreventivo(letto),
          [{ nome: `Preventivo-${letto.numero}.pdf`, contenuto: Buffer.from(pdf).toString('base64') }],
          letto.referente,
        );
        esito = 'Promemoria inviato al cliente';
        inviati++;
      }
      // rileggo prima di salvare: nel frattempo qualcuno può averlo modificato dal pannello
      const p = ((await archivioPreventivi().get(letto.numero, { type: 'json' })) as Preventivo | null) ?? null;
      if (p) {
        p.ricordato = letto.validoFino;
        if (esito.startsWith('Promemoria inviato')) p.storico = [...(p.storico ?? []), { data: new Date().toISOString(), chi: 'Promemoria automatico', azione: `Ricordata la scadenza a ${p.cliente.email}` }];
        await archivioPreventivi().setJSON(p.numero, p);
      }
      riepilogo.push({ p: letto, esito });
    } catch (e) {
      console.error(`Promemoria del preventivo ${letto.numero} non inviato`, e);
    }
  }
  if (riepilogo.length)
    await inviaEmail({ email: emailNegozio() }, emailPreventiviInScadenza(riepilogo)).catch((e) => console.error('Riepilogo dei preventivi non inviato', e));
  return new Response(JSON.stringify({ inviati, inScadenza: riepilogo.length }), { headers: { 'Content-Type': 'application/json' } });
};

// ogni giorno alle 7:00 UTC, insieme agli altri promemoria
export const config: Config = { schedule: '0 7 * * *' };
