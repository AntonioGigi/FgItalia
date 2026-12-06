import type { Config } from '../lib/tipi';
import { leggiImpostazioni, registroDal } from '../lib/collaboratori';
import { emailNegozio, emailRiepilogoCollaboratori, inviaEmail } from '../lib/email';

/**
 * Ogni mattina, se il titolare ha scelto "riepilogo" invece degli avvisi uno per uno,
 * manda una sola email con quello che i collaboratori hanno fatto nelle ultime 24 ore.
 */
export default async () => {
  if ((await leggiImpostazioni()).avvisi !== 'riepilogo') return new Response(JSON.stringify({ inviato: false, motivo: 'avvisi subito' }));
  const ieri = new Date(Date.now() - 86_400_000);
  const voci = (await registroDal(ieri)).filter((v) => v.chi.ruolo === 'collaboratore');
  if (!voci.length) return new Response(JSON.stringify({ inviato: false, motivo: 'nessuna attività' }));
  const ora = new Intl.DateTimeFormat('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const giorno = new Intl.DateTimeFormat('it-IT', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Rome' }).format(ieri);
  await inviaEmail(
    { email: emailNegozio() },
    emailRiepilogoCollaboratori(
      giorno,
      voci.map((v) => ({ ora: ora.format(new Date(v.data)), nome: v.chi.nome, azione: v.azione, dettaglio: v.dettaglio })),
    ),
  );
  return new Response(JSON.stringify({ inviato: true, voci: voci.length }), { headers: { 'Content-Type': 'application/json' } });
};

// ogni giorno alle 7:00 UTC (8 o 9 in Italia), insieme ai promemoria di manutenzione
export const config: Config = { schedule: '0 7 * * *' };
