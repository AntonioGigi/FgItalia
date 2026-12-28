import type { APIRoute } from 'astro';
import { getEntry } from 'astro:content';
import { prodottiPubblicati } from '../../lib/catalogo';
import { daConfrontare, type Scheda } from '../../lib/confronto';
import { scontoPer } from '../../lib/promozioni';
import { prezzo, statiDisponibilita } from '../../lib/sito';

export const GET: APIRoute = async () => {
  const schede: Scheda[] = await Promise.all(
    daConfrontare(await prodottiPubblicati()).map(async (p) => {
      const marca = p.data.marca && (await getEntry(p.data.marca));
      const valore = prezzo((await scontoPer(p))?.prezzo ?? p.data.prezzo);
      const da = new Set(p.data.varianti.map((v) => v.prezzo).filter(Boolean)).size > 1;
      return {
        id: p.id,
        titolo: p.data.titolo,
        gruppo: p.data.sottocategoria ?? '',
        marca: marca?.data.nome ?? '',
        immagine: p.data.immagini[0] ?? '',
        prezzo: valore ? `${da ? 'da ' : ''}${valore} + IVA` : 'Su richiesta',
        disponibilita: statiDisponibilita[p.data.disponibilita].etichetta,
        pdf: p.data.scheda_pdf ?? '',
        prova: p.data.categoria.id === 'apparecchiature',
        specifiche: p.data.specifiche,
      };
    }),
  );
  return new Response(JSON.stringify(schede), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
