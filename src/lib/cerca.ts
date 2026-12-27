/**
 * Ricerca nel catalogo che perdona: maiuscole, accenti, singolari e plurali, parole di tutti i giorni ed errori di
 * battitura. Si passa al livello più largo solo se quello più preciso non trova nulla.
 */
export const normale = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

const INUTILI = new Set('a ad al alla alle con da dal dei del della delle di e ed gli i il in la le lo mi per serve cerco vorrei un una uno su macchina macchinario apparecchio strumento prodotto prodotti'.split(' '));

/** parola del cliente (senza la vocale finale) → parole usate nel catalogo */
const SINONIMI: Record<string, string[]> = {
  magnet: ['magneto'],
  cerott: ['tape', 'taping'],
  nastr: ['tape', 'taping'],
  kinesi: ['tape', 'taping'],
  pomat: ['crema'],
  corrent: ['elettroterapia'],
  elettrostimolator: ['elettroterapia', 'elettrostimol'],
  stimolator: ['elettroterapia', 'elettrostimol'],
  ultrasuon: ['ultrasuon'],
  radiofrequenz: ['tecar'],
  diatermi: ['tecar'],
  piastr: ['elettrod'],
};

const radice = (p: string) => (p.length > 4 ? p.replace(/[aeiou]{1,2}$/, '') : p);

/** Lettere da cambiare per passare da una parola all'altra (due vicine scambiate contano una) */
function distanza(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/**
 * Quali testi (già passati da `normale`) corrispondono alla ricerca.
 * `simili` = nessuno conteneva proprio quelle parole: sono i risultati più vicini.
 */
export function cercaTesti(testi: string[], ricerca: string): { trovati: boolean[]; simili: boolean } {
  const tutte = normale(ricerca).split(/[\s,;]+/).filter(Boolean);
  const utili = tutte.filter((p) => !INUTILI.has(p));
  const parole = utili.length ? utili : tutte;
  const prova = (ok: (testo: string, parola: string) => boolean) => testi.map((t) => parole.every((p) => ok(t, p)));
  const esatti = prova((t, p) => t.includes(p));
  if (esatti.some(Boolean)) return { trovati: esatti, simili: false };

  const larghi = prova((t, p) => t.includes(radice(p)) || (SINONIMI[radice(p)] ?? []).some((s) => t.includes(s)));
  if (larghi.some(Boolean)) return { trovati: larghi, simili: false };

  const vocabolario = testi.map((t) => [...new Set(t.split(/[^a-z0-9]+/).filter((p) => p.length > 3).map(radice))]);
  const somiglia = (t: string, i: number, p: string) => {
    const r = radice(p);
    if (t.includes(r) || (SINONIMI[r] ?? []).some((s) => t.includes(s))) return true;
    if (p.length < 4 || /\d/.test(p)) return false;
    const massimo = p.length >= 8 ? 2 : 1;
    return vocabolario[i].some((v) => {
      // chi scrive "magnetotreapia" o solo l'inizio della parola
      const confronto = v.length > r.length + 1 ? v.slice(0, r.length) : v;
      return Math.abs(confronto.length - r.length) <= massimo && distanza(r, confronto) <= massimo;
    });
  };
  const vicini = testi.map((t, i) => parole.every((p) => somiglia(t, i, p)));
  if (vicini.some(Boolean)) return { trovati: vicini, simili: true };

  // "laser schiena": nessun prodotto ha tutte le parole, si mostrano quelli che ne hanno almeno una
  const lunghe = parole.filter((p) => p.length > 3);
  const parziali = testi.map((t, i) => parole.length > 1 && lunghe.some((p) => somiglia(t, i, p)));
  return { trovati: parziali, simili: parziali.some(Boolean) };
}
