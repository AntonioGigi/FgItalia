import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { giornoISO, oggiItaliano } from '../lib/articoli';
import { prodottiPubblicati, novitaPubblicate, approfondimentiPubblicati } from '../lib/catalogo';

export const GET: APIRoute = async ({ site }) => {
  const percorsi = [
    '/',
    '/prodotti/',
    '/chi-siamo/',
    '/domande-frequenti/',
    '/novita/',
    '/corsi/',
    '/trova/',
    '/confronta/',
    '/dimostrazione/',
    '/progetta-studio/',
    '/approfondimenti/',
    '/offerte/',
    '/contatti/',
    '/privacy/',
    ...(await getCollection('categorie')).map((c) => `/categorie/${c.id}/`),
    ...(await prodottiPubblicati()).map((p) => `/prodotti/${p.id}/`),
    ...(await novitaPubblicate()).map((n) => `/novita/${n.id}/`),
    // quelli in programma entrano alla prima pubblicazione dopo la loro data
    ...(await approfondimentiPubblicati()).filter((a) => giornoISO(a.data.data) <= oggiItaliano()).map((a) => `/approfondimenti/${a.id}/`),
  ];

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${percorsi.map((p) => `  <url><loc>${new URL(p, site)}</loc></url>`).join('\n')}
</urlset>
`;

  return new Response(xml, { headers: { 'Content-Type': 'application/xml; charset=utf-8' } });
};
