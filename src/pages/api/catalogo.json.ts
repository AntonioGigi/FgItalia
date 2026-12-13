import type { APIRoute } from 'astro';
import { prodottiPubblicati } from '../../lib/catalogo';
import { promozioniAttive, scontoDa, scontoSu } from '../../lib/promozioni';
import { idVariante, titoloVariante } from '../../lib/varianti';
import { sito } from '../../lib/sito';
import type { Catalogo } from '../../lib/negozio';

/**
 * Prezzi e disponibilità attuali, letti dal carrello e dalla funzione di pagamento:
 * il prezzo pagato è sempre quello pubblicato sul sito, mai quello inviato dal browser.
 */
export const GET: APIRoute = async () => {
  const promozioni = await promozioniAttive();
  const catalogo: Catalogo = {
    negozioAttivo: sito.negozio_attivo,
    spedizione: { costo: sito.spedizione_costo, gratisDa: sito.spedizione_gratis_da },
    prodotti: Object.fromEntries(
      (await prodottiPubblicati()).flatMap((p) => {
        const sconto = scontoDa(promozioni, p);
        const comune = { disponibilita: p.data.disponibilita, immagine: p.data.immagini[0] };
        if (p.data.varianti.length) {
          // si compra solo una variante precisa: il prodotto "generico" resta senza prezzo
          return [
            [p.id, { titolo: p.data.titolo, ...comune }],
            ...p.data.varianti.map((v) => {
              const s = scontoSu(sconto, v.prezzo);
              return [
                idVariante(p.id, v.nome),
                {
                  titolo: titoloVariante(p.data.titolo, v.nome),
                  prezzo: s?.prezzo ?? v.prezzo,
                  ...(s && { prezzoListino: s.listino, sconto: s.percentuale }),
                  ...comune,
                },
              ];
            }),
          ];
        }
        return [
          [
            p.id,
            {
              titolo: p.data.titolo,
              prezzo: sconto?.prezzo ?? p.data.prezzo,
              ...(sconto && { prezzoListino: sconto.listino, sconto: sconto.percentuale }),
              ...comune,
            },
          ],
        ];
      }),
    ),
  };
  return new Response(JSON.stringify(catalogo), { headers: { 'Content-Type': 'application/json' } });
};
