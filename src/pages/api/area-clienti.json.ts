import type { APIRoute } from 'astro';
import { prodottiPubblicati } from '../../lib/catalogo';
import { idVariante, titoloVariante } from '../../lib/varianti';

const TITOLI_DOCUMENTI = { scheda: 'Scheda tecnica' };

/**
 * Per l'area clienti: documenti di ogni prodotto, quali sono materiali di consumo da
 * riordinare e ogni quanti mesi va fatta la manutenzione delle apparecchiature.
 */
export const GET: APIRoute = async () => {
  const schede = Object.fromEntries(
    (await prodottiPubblicati()).flatMap((p) => {
      const d = p.data;
      const apparecchiatura = d.categoria.id === 'apparecchiature';
      const mesi = d.manutenzione_mesi ?? (apparecchiatura ? 12 : 0);
      const scheda = {
        titolo: d.titolo,
        codice: d.codice,
        tipo: d.sottocategoria,
        immagine: d.immagini[0],
        consumabile: d.consumabile ?? d.categoria.id === 'materiali-di-consumo',
        ...(mesi > 0 && { manutenzioneMesi: mesi }),
        documenti: [
          ...(d.scheda_pdf ? [{ titolo: TITOLI_DOCUMENTI.scheda, file: d.scheda_pdf, tipo: 'scheda' }] : []),
          ...d.documenti,
        ],
      };
      // ogni variante (es. Acero / Rovere) ha la stessa scheda, con il suo nome e codice
      return [
        [p.id, scheda],
        ...d.varianti.map((v) => [
          idVariante(p.id, v.nome),
          { ...scheda, titolo: titoloVariante(d.titolo, v.nome), codice: v.codice ?? d.codice },
        ]),
      ];
    }),
  );
  return new Response(JSON.stringify(schede), { headers: { 'Content-Type': 'application/json' } });
};
