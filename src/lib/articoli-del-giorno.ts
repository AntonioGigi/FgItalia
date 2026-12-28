/** Nel browser: mostra gli articoli arrivati alla loro data. Gli elenchi hanno [data-articoli="quanti"], le voci [data-dal] */
import { daMostrare, oggiItaliano } from './articoli';

const oggi = oggiItaliano();
for (const elenco of document.querySelectorAll<HTMLElement>('[data-articoli]')) {
  const voci = [...elenco.querySelectorAll<HTMLElement>('[data-dal]')];
  const visibili = daMostrare(voci.map((v) => v.dataset.dal!), oggi, Number(elenco.dataset.articoli) || undefined);
  voci.forEach((v, i) => (v.hidden = !visibili[i]));
  const sezione = elenco.closest<HTMLElement>('[data-sezione-articoli]');
  if (sezione) sezione.hidden = !visibili.includes(true);
}
