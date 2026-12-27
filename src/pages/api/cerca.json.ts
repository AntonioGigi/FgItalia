import type { APIRoute } from 'astro';
import { prodottiPubblicati, testoRicerca } from '../../lib/catalogo';

/** Elenco leggero dei prodotti per la finestra "Cerca" (src/components/Cerca.astro) */
export const GET: APIRoute = async () => {
  const prodotti = await Promise.all(
    (await prodottiPubblicati()).map(async (p) => ({
      id: p.id,
      titolo: p.data.titolo,
      immagine: p.data.immagini[0] ?? '',
      testo: await testoRicerca(p),
    })),
  );
  return new Response(JSON.stringify(prodotti), { headers: { 'Content-Type': 'application/json' } });
};
