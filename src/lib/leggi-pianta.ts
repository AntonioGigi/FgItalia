/**
 * Dal disegno di una piantina ai muri, sul dispositivo di chi la carica: niente viene inviato.
 * Si leggono i muri dritti (orizzontali e verticali) pieni o a doppia linea; quelli obliqui o curvi si aggiungono a mano.
 */
import { risolvi } from './studio';
import { Mappa, ricentra, type Apertura, type Muro, type Piano } from './piano';

export interface Grigi {
  px: Uint8Array | Uint8ClampedArray;
  w: number;
  h: number;
}
/** Barra lungo un asse: c = posizione di traverso, da/a = estremi, s = spessore */
interface Barra {
  c: number;
  da: number;
  a: number;
  s: number;
}

/** Inchiostro: più scuro di quello che ha intorno, così le ombre di una foto non contano */
function inchiostro({ px, w, h }: Grigi, raggio: number): Uint8Array {
  const somma = new Float64Array((w + 1) * (h + 1));
  const conta = new Uint32Array(256);
  for (let y = 0; y < h; y++) {
    let riga = 0;
    for (let x = 0; x < w; x++) {
      const v = px[y * w + x];
      riga += v;
      conta[v]++;
      somma[(y + 1) * (w + 1) + x + 1] = somma[y * (w + 1) + x + 1] + riga;
    }
  }
  let [carta, n] = [255, 0];
  while (carta > 0 && (n += conta[carta]) < w * h * 0.15) carta--;
  const m = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.max(0, y - raggio), Math.min(h, y + raggio + 1)];
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.max(0, x - raggio), Math.min(w, x + raggio + 1)];
      const s = somma[y1 * (w + 1) + x1] - somma[y0 * (w + 1) + x1] - somma[y1 * (w + 1) + x0] + somma[y0 * (w + 1) + x0];
      const v = px[y * w + x];
      m[y * w + x] = Number(v < (s / ((x1 - x0) * (y1 - y0))) * 0.84 || v < carta * 0.3);
    }
  }
  return m;
}

/** Tiene solo quello che contiene un quadrato di lato k: spariscono scritte e linee sottili */
function apri(m: Uint8Array, w: number, h: number, k: number): Uint8Array {
  const passa = (sorgente: Uint8Array, minimo: number, verso: number) => {
    const s = new Int32Array((w + 1) * (h + 1));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) s[(y + 1) * (w + 1) + x + 1] = sorgente[y * w + x] + s[y * (w + 1) + x + 1] + s[(y + 1) * (w + 1) + x] - s[y * (w + 1) + x];
    const fuori = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const [x0, y0] = verso > 0 ? [x, y] : [x - k + 1, y - k + 1];
      const [a, b, c, d] = [Math.max(0, x0), Math.max(0, y0), Math.min(w, x0 + k), Math.min(h, y0 + k)];
      fuori[y * w + x] = Number(s[d * (w + 1) + c] - s[b * (w + 1) + c] - s[d * (w + 1) + a] + s[b * (w + 1) + a] >= minimo);
    }
    return fuori;
  };
  // qualche puntino bianco dentro un muro stampato male non lo cancella
  return passa(passa(m, Math.ceil(k * k * 0.93), 1), 1, -1);
}

const ingrossa = (m: Uint8Array, w: number, h: number, r: number) => {
  const passata = (s: Uint8Array, W: number, H: number) => {
    const f = new Uint8Array(s.length);
    for (let y = 0; y < H; y++) for (let x = 0, fino = -1; x < W + r; x++) {
      if (x < W && s[y * W + x]) fino = x + r;
      if (x >= r && fino >= x - r) f[y * W + x - r] = 1;
    }
    return f;
  };
  return giraMaschera(passata(giraMaschera(passata(m, w, h), w, h), h, w), h, w);
};

const giraMaschera = (m: Uint8Array, w: number, h: number) => {
  const t = new Uint8Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = m[y * w + x];
  return t;
};

/** Toglie le macchie piccole: lettere, numeri, puntini */
function senzaScritte(m: Uint8Array, w: number, h: number, minimo: number): Uint8Array {
  const f = new Uint8Array(m.length);
  const visti = new Uint8Array(m.length);
  for (let i = 0; i < m.length; i++) {
    if (!m[i] || visti[i]) continue;
    const pezzo = [i];
    visti[i] = 1;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    for (let n = 0; n < pezzo.length; n++) {
      const x = pezzo[n] % w;
      const y = (pezzo[n] - x) / w;
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      for (let v = Math.max(0, y - 1); v <= Math.min(h - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(w - 1, x + 1); u++) if (m[v * w + u] && !visti[v * w + u]) { visti[v * w + u] = 1; pezzo.push(v * w + u); }
    }
    if (Math.max(x1 - x0, y1 - y0) >= minimo) for (const j of pezzo) f[j] = 1;
  }
  return f;
}

/** Lunghezza del tratto orizzontale che passa da ogni pixel */
function tratti(m: Uint8Array, w: number, h: number, buco = 0): Uint16Array {
  const t = new Uint16Array(m.length);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!m[y * w + x]) continue;
      let [fine, vuoti] = [x, 0];
      for (let k = x + 1; k < w && vuoti <= buco; k++) if (m[y * w + k]) [fine, vuoti] = [k, 0]; else vuoti++;
      for (let k = x; k <= fine; k++) t[y * w + k] = fine - x + 1;
      x = fine;
    }
  return t;
}

/** Unisce i tratti di righe vicine in barre orizzontali, misure in pixel */
function barre(m: Uint8Array, w: number, h: number, minimo: number): Barra[] {
  interface Blocco { da: number; a: number; area: number; cy: number; x0: number; x1: number; y: number }
  const chiusi: Blocco[] = [];
  let aperti: Blocco[] = [];
  for (let y = 0; y <= h; y++) {
    const nuovi: Blocco[] = [];
    if (y < h)
      for (let x = 0; x < w; x++) {
        if (!m[y * w + x]) continue;
        const x0 = x;
        while (x < w && m[y * w + x]) x++;
        const n = x - x0;
        if (n < minimo) continue;
        // continua la barra della riga sopra se si sovrappone per almeno metà
        const b = aperti.find((q) => q.y === y - 1 && Math.min(q.x1, x) - Math.max(q.x0, x0) > Math.min(n, q.x1 - q.x0) * 0.5);
        if (b) {
          b.y = y; b.x0 = x0; b.x1 = x; b.area += n; b.cy += n * (y + 0.5);
          b.da = Math.min(b.da, x0); b.a = Math.max(b.a, x);
        } else nuovi.push({ da: x0, a: x, area: n, cy: n * (y + 0.5), x0, x1: x, y });
      }
    aperti = [...aperti.filter((q) => (q.y >= y ? true : (chiusi.push(q), false))), ...nuovi];
  }
  return [...chiusi, ...aperti].map((b) => ({ c: b.cy / b.area, da: b.da, a: b.a, s: b.area / (b.a - b.da) }));
}

const comune = (p: Barra, q: Barra) => Math.min(p.a, q.a) - Math.max(p.da, q.da);

/** Muri disegnati con due linee parallele; una terza linea in mezzo è una finestra */
function doppie(linee: Barra[], sottili = linee): { muri: Barra[]; vetri: Barra[]; sole: Barra[] } {
  // i gradini di una scala sono tante linee uguali in fila
  const buone = linee.filter((q) => linee.filter((r) => Math.abs(r.c - q.c) < 1.7 && Math.abs(r.da - q.da) < 0.15 && Math.abs(r.a - q.a) < 0.15).length < 5);
  const coppie = buone.flatMap((p, i) => buone.slice(i + 1).map((q) => ({ p, q, d: Math.abs(p.c - q.c), n: comune(p, q) }))).filter((k) => k.d >= 0.06 && k.d <= 0.5 && k.n >= 0.35);
  // la linea in mezzo ad altre due è un vetro, non la faccia di un muro
  const mezzo = (q: Barra) => sottili !== linee && [-1, 1].every((z) => sottili.some((r) => (r.c - q.c) * z > 0.05 && (r.c - q.c) * z < 0.24 && comune(r, q) > (q.a - q.da) * 0.7));
  const interne = new Set(buone.filter(mezzo));
  // gli spessori che si ripetono sono quelli dei muri
  const peso = (d: number) => coppie.reduce((s, k) => s + (Math.abs(k.d - d) < 0.03 ? k.n : 0), 0);
  coppie.sort((a, b) => b.n * peso(b.d) - a.n * peso(a.d));
  const usate = new Map<Barra, [number, number][]>();
  const muri: Barra[] = [];
  const vetri: Barra[] = [];
  for (const { p, q, d } of coppie) {
    if (interne.has(p) || interne.has(q)) continue;
    const [da, a] = [Math.max(p.da, q.da), Math.min(p.a, q.a)];
    const occupata = [p, q].some((r) => (usate.get(r) ?? []).some(([u, v]) => Math.min(v, a) - Math.max(u, da) > (a - da) * 0.3));
    const c = (p.c + q.c) / 2;
    if (occupata || muri.some((m) => Math.abs(m.c - c) < (m.s + d) / 2 - 0.02 && Math.min(m.a, a) - Math.max(m.da, da) > (a - da) * 0.3)) continue;
    for (const r of [p, q]) usate.set(r, [...(usate.get(r) ?? []), [da, a]]);
    muri.push({ c, da, a, s: d });
    for (const r of sottili === linee ? buone : sottili) if (r !== p && r !== q && Math.abs(r.c - c) < d / 2 - 0.02 && comune(r, { c, da, a, s: d }) >= 0.4) vetri.push(r);
  }
  const sole = linee.filter((q) => {
    const usata = (usate.get(q) ?? []).reduce((s, [u, v]) => s + v - u, 0);
    return q.a - q.da > 0.6 && usata < (q.a - q.da) * 0.3 && !muri.some((m) => Math.abs(m.c - q.c) < m.s / 2 + 0.08 && comune(m, q) > (q.a - q.da) * 0.5);
  });
  return { muri, vetri, sole };
}

/** Tratti allineati e quasi attaccati diventano uno solo */
function unisci(b: Barra[], scarto = 0.07, buco = 0.14): Barra[] {
  const tutte = [...b].sort((p, q) => p.da - q.da);
  const fuori: Barra[] = [];
  for (const q of tutte) {
    const p = fuori.find((r) => Math.abs(r.c - q.c) < Math.max(scarto, (r.s + q.s) / 4) && q.da - r.a < buco);
    if (!p) { fuori.push({ ...q }); continue; }
    const [n, m] = [p.a - p.da, q.a - q.da];
    p.c = (p.c * n + q.c * m) / (n + m);
    p.s = (p.s * n + q.s * m) / (n + m);
    p.a = Math.max(p.a, q.a);
  }
  return fuori;
}

interface Tratto extends Barra { tocca: [boolean, boolean]; buchi: { da: number; a: number; tipo: Apertura['tipo'] }[] }

/** Aggancia gli estremi ai muri che incrociano e, dove un muro si interrompe davanti a un altro, mette una porta o una finestra */
function collega(miei: Barra[], altri: Barra[], linee: Barra[], vetri: Barra[], bordo: [number, number], soglie = false): Tratto[] {
  const muri: Tratto[] = miei.map((q): Tratto => ({ ...q, tocca: [false, false], buchi: [] })).sort((p, q) => p.da - q.da);
  const copre = (v: Barra, c: number) => v.da - 0.18 <= c && v.a + 0.18 >= c;
  for (const m of muri)
    for (const k of [0, 1] as const) {
      const e = k ? m.a : m.da;
      const v = altri.filter((q) => copre(q, m.c) && Math.abs(q.c - e) <= q.s / 2 + (soglie ? 0.28 : 0.16)).sort((p, q) => Math.abs(p.c - e) - Math.abs(q.c - e))[0];
      if (!v) continue;
      m.tocca[k] = true;
      if (k) m.a = v.c; else m.da = v.c;
    }
  const tipo = (c: number, s: number, da: number, a: number): Apertura['tipo'] => {
    const vetro = linee.some((q) => Math.abs(q.c - c) < (soglie ? s / 2 - 0.045 : s / 2 + 0.05) && Math.min(q.a, a) - Math.max(q.da, da) > (a - da) * 0.65);
    if (vetro) return 'finestra';
    const esterno = Math.abs(c - bordo[0]) < 0.35 || Math.abs(c - bordo[1]) < 0.35;
    return a - da <= 1.35 ? 'porta' : esterno ? 'finestra' : 'varco';
  };
  for (let i = 0; i < muri.length; i++) {
    const m = muri[i];
    for (const verso of [1, -1] as const) {
      const k = verso > 0 ? 1 : 0;
      for (let giro = 0; giro < 20 && !m.tocca[k]; giro++) {
        const e = verso > 0 ? m.a : m.da;
        const avanti = (v: number) => (v - e) * verso;
        const fila = muri.filter((q) => q !== m && Math.abs(q.c - m.c) < 0.14 && avanti(verso > 0 ? q.da : q.a) > 0).sort((p, q) => avanti(verso > 0 ? p.da : p.a) - avanti(verso > 0 ? q.da : q.a))[0];
        const traverso = altri.filter((q) => copre(q, m.c) && avanti(q.c) > 0).sort((p, q) => avanti(p.c) - avanti(q.c))[0];
        const [d1, d2] = [fila ? avanti(verso > 0 ? fila.da : fila.a) : Infinity, traverso ? avanti(traverso.c) - traverso.s / 2 : Infinity];
        if (d1 <= d2 + 0.2 && d1 <= 3.4) {
          const [da, a] = verso > 0 ? [e, fila.da] : [fila.a, e];
          if (a - da >= 0.5) m.buchi.push({ da, a, tipo: tipo(m.c, m.s, da, a) });
          m.buchi.push(...fila.buchi);
          if (verso > 0) m.a = fila.a; else m.da = fila.da;
          m.tocca[k] = fila.tocca[k];
          const j = muri.indexOf(fila);
          muri.splice(j, 1);
          if (j < i) i--;
        } else if (d2 <= 1.8) {
          const fine = traverso.c - (verso * traverso.s) / 2;
          const [da, a] = verso > 0 ? [e, fine] : [fine, e];
          if (a - da >= 0.5) m.buchi.push({ da, a, tipo: tipo(m.c, m.s, da, a) });
          if (verso > 0) m.a = traverso.c; else m.da = traverso.c;
          m.tocca[k] = true;
        } else break;
      }
    }
  }
  for (const v of vetri) {
    const m = muri.find((q) => Math.abs(q.c - v.c) < q.s / 2 && comune(q, v) >= 0.4);
    if (m && !m.buchi.some((b) => Math.min(b.a, v.a) - Math.max(b.da, v.da) > 0.1)) m.buchi.push({ da: Math.max(m.da, v.da), a: Math.min(m.a, v.a), tipo: 'finestra' });
  }
  return muri;
}

/**
 * Legge i muri da un'immagine già raddrizzata, vista dall'alto, che copre l × p metri più un margine uguale tutto intorno.
 */
export function leggiPianta(img: Grigi, l: number, p: number, margine: number): Piano {
  const k = img.w / (l + 2 * margine);
  const { w, h } = img;
  const nero = inchiostro(img, Math.round(0.8 * k));
  const largo = Math.max(3, Math.round(0.055 * k));
  const pieno = apri(nero, w, h, largo);
  const metri = (b: Barra[], centro: number, meta: number): Barra[] => b.map((q) => ({ c: q.c / k - margine - centro, da: q.da / k - margine - meta, a: q.a / k - margine - meta, s: q.s / k }));
  const nelVerso = (lato: 'x' | 'z', solido = pieno) => {
    const [W, H] = lato === 'x' ? [w, h] : [h, w];
    const [N, P] = lato === 'x' ? [nero, solido] : [giraMaschera(nero, w, h), giraMaschera(solido, w, h)];
    const [centro, meta] = lato === 'x' ? [p / 2, l / 2] : [l / 2, p / 2];
    const lungoRiga = tratti(P, W, H, 2);
    const diTraverso = giraMaschera2(tratti(giraMaschera(P, W, H), H, W, 2), H, W);
    const scelti = new Uint8Array(P.length);
    for (let i = 0; i < P.length; i++) scelti[i] = Number(P[i] && (lungoRiga[i] >= diTraverso[i] * 1.4 || (lungoRiga[i] > 0.6 * k && diTraverso[i] > 0.6 * k)));
    const muri = metri(barre(scelti, W, H, Math.max(4, 0.12 * k)), centro, meta).filter((q) => q.a - q.da > 0.2 && q.s < 0.7);
    // linee sottili: quello che resta togliendo i muri pieni
    const lunghe = tratti(N, W, H, 2);
    const fini = new Uint8Array(N.length);
    for (let i = 0; i < N.length; i++) fini[i] = Number(lunghe[i] >= 0.4 * k && !P[i]);
    const linee = unisciLinee(metri(barre(fini, W, H, 0.3 * k), centro, meta).filter((q) => q.s < 0.07));
    // una striscia sottile nel prolungamento di un muro spesso è il vetro di una finestra
    const vetro = (q: Barra) => muri.some((m) => m.s > q.s * 2.2 && Math.abs(m.c - q.c) < m.s / 2 && Math.max(m.da - q.a, q.da - m.a) < 0.14);
    return { muri: unisci(muri.filter((q) => !vetro(q))), linee: [...linee, ...muri.filter(vetro)] };
  };
  const [X, Z] = [nelVerso('x'), nelVerso('z')];
  const somma = (b: Barra[]) => b.reduce((s, q) => s + q.a - q.da, 0);
  type Lettura = { mx: Barra[]; mz: Barra[]; vx: Barra[]; vz: Barra[]; soglie: boolean; tratto?: number; forti?: [Barra[], Barra[]]; lx?: Barra[]; lz?: Barra[] };
  const sottile = (linee: Barra[], m: Barra[]) => [...linee, ...m.filter((q) => q.s < 0.11)];
  const tutti = [...X.muri, ...Z.muri].sort((a, b) => a.s - b.s);
  // la linea più sottile fra quelle marcate
  const trattoA = (parte: number) => {
    let conto = 0;
    return tutti.find((q) => (conto += q.a - q.da) > somma(tutti) * parte)?.s ?? 1;
  };

  const aPieno = (): Lettura => ({ mx: X.muri, mz: Z.muri, vx: [], vz: [], soglie: false });
  const aDoppiaLinea = (): Lettura => {
    const [dx, dz] = [doppie(X.linee, sottile(X.linee, X.muri)), doppie(Z.linee, sottile(Z.linee, Z.muri))];
    const fuori = (m: Barra[], d: Barra[]) => m.filter((q) => !d.some((v) => Math.abs(v.c - q.c) < v.s / 2 && comune(v, q) > 0));
    return { mx: [...fuori(X.muri, dx.muri), ...unisci(dx.muri)], mz: [...fuori(Z.muri, dz.muri), ...unisci(dz.muri)], vx: dx.vetri, vz: dz.vetri, soglie: false };
  };
  // dove la linea a mano si sdoppia per un tratto c'è una finestra
  const sdoppiate = (b: Barra[], orizzontali: boolean): Barra[] => b.flatMap((q) => {
    const [cu, cv] = orizzontali ? [l / 2, p / 2] : [p / 2, l / 2];
    const passo = 0.04;
    const due = Array.from({ length: Math.floor((q.a - q.da) / passo) }, (_, i) => {
      const u = Math.round((q.da + i * passo + margine + cu) * k);
      let [righe, vuoto, prima] = [0, 99, 0];
      for (let v = Math.round((q.c - 0.2 + margine + cv) * k); v <= (q.c + 0.2 + margine + cv) * k; v++) {
        const [x, y] = orizzontali ? [u, v] : [v, u];
        const n = x >= 0 && y >= 0 && x < w && y < h ? nero[y * w + x] : 0;
        if (n && !prima && vuoto >= 0.045 * k) righe++;
        vuoto = n ? 0 : vuoto + 1;
        prima = n;
      }
      return righe === 2;
    });
    const fuori: Barra[] = [];
    for (let i = 0; i < due.length; i++) {
      if (!due[i]) continue;
      let [fine, no] = [i, 0];
      for (let j = i + 1; j < due.length && no < 5; j++) if (due[j]) [fine, no] = [j, 0]; else no++;
      if ((fine - i) * passo > 0.6) fuori.push({ c: q.c, da: q.da + i * passo, a: q.da + fine * passo, s: 0.03 });
      i = fine;
    }
    return fuori;
  });
  // linee ingrossate: il tremolio della mano sparisce e si leggono come muri pieni
  const aMano = (): Lettura => {
    const grosse = ingrossa(senzaScritte(nero, w, h, 0.5 * k), w, h, Math.round(0.07 * k));
    const singole = (b: Barra[]) => unisci(b.filter((q) => q.s < 0.4 && q.a - q.da > 0.25).map((q) => ({ ...q, da: q.da + 0.07, a: q.a - 0.07, s: 0.1 })), 0.24, 0.45).filter((q) => q.a - q.da > 0.3);
    const [sx, sz] = [singole(nelVerso('x', grosse).muri), singole(nelVerso('z', grosse).muri)];
    return { mx: sx, mz: sz, vx: sdoppiate(sx, true), vz: sdoppiate(sz, false), soglie: false };
  };
  // doppia linea marcata: ogni linea sembra un muro sottile, il muro vero è lo spazio fra le due
  const aLineaMarcata = (tratto: number, conSole: boolean) => (): Lettura => {
    const fini = (b: Barra[]) => b.filter((q) => q.s < tratto * 1.6);
    const vicine = (b: Barra[]) => b.filter((q) => q.s < tratto * 2.2);
    const [lx, lz] = [[...X.linee, ...vicine(X.muri)], [...Z.linee, ...vicine(Z.muri)]].map((b) => b.filter((q) => q.s >= 0.02));
    const [dx, dz] = [doppie(fini(X.muri), lx), doppie(fini(Z.muri), lz)];
    // resta anche chi è già pieno: due linee così vicine che in foto si toccano
    const insieme = (b: Barra[], d: ReturnType<typeof doppie>) => unisci([...d.muri.map((q) => ({ ...q, s: q.s + tratto })), ...b.filter((q) => q.s >= tratto * 1.6)]);
    let [mx, mz, vx, vz] = [insieme(X.muri, dx), insieme(Z.muri, dz), dx.vetri, dz.vetri];
    // vetrine e soglie hanno le stesse due linee ma sottili: valgono se continuano un muro spesso uguale o ne uniscono due
    const spessori = [...dx.muri, ...dz.muri].map((q) => q.s);
    const aggiunte = (linee: Barra[], miei: Barra[], altri: Barra[]) => {
      const lunghe = unisciLinee(linee, 0.035, 0.7).filter((q) => q.a - q.da > 0.5);
      const nuovi: Barra[] = [];
      const coppie = lunghe.flatMap((a, i) => lunghe.slice(i + 1).map((b) => ({ c: (a.c + b.c) / 2, da: Math.max(a.da, b.da), a: Math.min(a.a, b.a), s: Math.abs(a.c - b.c) }))).filter((q) => q.a - q.da > 0.5 && q.s >= 0.06 && spessori.some((s) => Math.abs(s - q.s) < 0.05));
      for (const q of coppie.sort((a, b) => (b.a - b.da) * b.s - (a.a - a.da) * a.s)) {
        if ([...miei, ...nuovi].some((m) => Math.abs(m.c - q.c) < (m.s + q.s) / 2 + 0.05 && comune(m, q) > 0.4 * (q.a - q.da))) continue;
        const tiene = (e: number) => altri.some((v) => Math.abs(v.c - e) < 0.8 && v.da - 0.25 <= q.c && v.a + 0.25 >= q.c) || miei.some((m) => Math.abs(m.c - q.c) < 0.1 && Math.min(Math.abs(m.da - e), Math.abs(m.a - e)) < 0.3);
        if (tiene(q.da) && tiene(q.a)) nuovi.push({ ...q, s: q.s + tratto });
      }
      const vetri = linee.filter((r) => r.a - r.da > 0.35 && nuovi.some((q) => Math.abs(r.c - q.c) < q.s / 2 - 0.06 && comune(r, q) > 0.35));
      // fin contro il muro che incontrano: in mezzo ci sono solo gli stipiti
      for (const q of nuovi) for (const v of altri) if (v.da - 0.25 <= q.c && v.a + 0.25 >= q.c) {
        if (Math.abs(v.c - q.da) < 0.8) q.da = v.c;
        else if (Math.abs(v.c - q.a) < 0.8) q.a = v.c;
      }
      return { nuovi, vetri };
    };
    const [ax, az] = [aggiunte(lx, mx, mz), aggiunte(lz, mz, mx)];
    [mx, mz, vx, vz] = [unisci([...mx, ...ax.nuovi]), unisci([...mz, ...az.nuovi]), [...vx, ...ax.vetri], [...vz, ...az.vetri]];
    // linee marcate rimaste sole: un tramezzo disegnato con un tratto unico, se non c'è già un muro lì
    const resto = (sole: Barra[], m: Barra[]) => sole.filter((q) => !m.some((v) => Math.abs(v.c - q.c) < v.s / 2 + 0.12 && comune(v, q) > (q.a - q.da) * 0.3));
    if (conSole) [mx, mz] = [unisci([...mx, ...resto(dx.sole, mx)]), unisci([...mz, ...resto(dz.sole, mz)])];
    return { mx, mz, vx, vz, soglie: true, lx, lz, tratto, forti: [dx.muri, dz.muri] };
  };
  // ogni pianta è disegnata a modo suo: si legge in tutti i modi e si tiene quella che ha più senso
  const marcate = [...new Set([0.25, 0.4].map(trattoA))].filter((v) => v < 0.1).flatMap((v) => [aLineaMarcata(v, true), aLineaMarcata(v, false)]);
  const letture = [aPieno, aDoppiaLinea, aMano, ...marcate].map((f) => componi(f()));
  return letture.reduce((a, b) => (b.voto > a.voto ? b : a)).piano;

  function componi({ mx, mz, vx, vz, soglie, tratto = 0, forti = [[], []], lx = X.linee, lz = Z.linee }: Lettura): { piano: Piano; voto: number } {
  // sbavature: doppioni appiccicati a un muro più lungo e pezzetti che non toccano niente (lettere, archi delle porte)
  const puliti = (b: Barra[], altri: Barra[]) => b.filter((q) => {
    if (b.some((m) => m !== q && m.a - m.da > (q.a - q.da) * 1.3 && Math.abs(m.c - q.c) < (m.s + q.s) / 2 + 0.06 && comune(m, q) > (q.a - q.da) * 0.7)) return false;
    const attaccato = altri.some((v) => v.da - 0.2 <= q.c && v.a + 0.2 >= q.c && [q.da, q.a].some((e) => Math.abs(v.c - e) <= v.s / 2 + 0.16));
    return attaccato || q.a - q.da > 0.55 || b.some((m) => m !== q && m.s > 0.6 * q.s && m.s < 1.7 * q.s && Math.abs(m.c - q.c) < 0.06 && m.a - m.da > 0.6 && Math.max(m.da - q.a, q.da - m.a) < 3);
  });
  [mx, mz] = [puliti(mx, mz), puliti(mz, mx)];
  const tx = collega(mx, mz, lx, vx, [-p / 2, p / 2], soglie);
  const tz = collega(mz, mx, lz, vz, [-l / 2, l / 2], soglie);
  // simbolo del catasto: una lineetta che attraversa il muro segna la porta
  const croci = (t: Tratto[], orizzontali: boolean) => {
    const [cu, cv] = orizzontali ? [l / 2, p / 2] : [p / 2, l / 2];
    const px = (v: number, centro: number) => Math.round((v + margine + centro) * k);
    // c'è inchiostro a questa distanza dal muro, con un po' di gioco se la lineetta è storta?
    const segno = (u: number, v: number, gioco: number) => {
      for (let d = -gioco; d <= gioco; d++) {
        const [x, y] = orizzontali ? [u + d, v] : [v, u + d];
        if (x >= 0 && y >= 0 && x < w && y < h && nero[y * w + x]) return true;
      }
      return false;
    };
    const quanto = (u: number, c: number, da: number, a: number, gioco: number) => {
      let [n, tot] = [0, 0];
      for (let v = px(c + Math.min(da, a), cv); v <= px(c + Math.max(da, a), cv); v++, tot++) n += Number(segno(u, v, gioco));
      return n / tot;
    };
    for (const q of t) {
      let ultima = -Infinity;
      for (let e = q.da + 0.25; e < q.a - 0.25; e += 1 / k) {
        if (e - ultima < 0.5) continue;
        const u = px(e, cu);
        const f = q.s / 2;
        if (![1, -1].every((z) => quanto(u, q.c, z * (f + 0.05), z * (f + 0.14), 2) > 0.95)) continue;
        // sola: né mobili né scritte ai fianchi, e finisce presto
        const largo = Math.round(0.12 * k);
        if ([1, -1].some((z) => [largo, -largo].some((o) => quanto(u + o, q.c, z * (f + 0.05), z * (f + 0.14), 2) > 0.3))) continue;
        if ([1, -1].some((z) => quanto(u, q.c, z * (f + 0.6), z * (f + 0.75), 3) > 0.7)) continue;
        ultima = e;
        const qui = q.buchi.find((b) => b.da < e + 0.15 && b.a > e - 0.15);
        const [da, a] = [Math.max(q.da + 0.05, e - 0.42), Math.min(q.a - 0.05, e + 0.42)];
        if (qui) {
          // porta e finestra una accanto all'altra
          if (qui.a - qui.da > 1.3) for (const [x, y] of [[qui.da, da - 0.05], [a + 0.05, qui.a]]) if (y - x > 0.45) q.buchi.push({ da: x, a: y, tipo: 'finestra' });
          if (qui.a - qui.da > 1.3) [qui.da, qui.a] = [da, a];
          qui.tipo = 'porta';
          continue;
        }
        if (!q.buchi.some((b) => Math.min(b.a, a) - Math.max(b.da, da) > 0.05)) q.buchi.push({ da, a, tipo: 'porta' });
      }
    }
  };
  // il vetro: una linea che corre in mezzo allo spessore del muro
  const inMezzo = (t: Tratto[], orizzontali: boolean) => {
    const [cu, cv] = orizzontali ? [l / 2, p / 2] : [p / 2, l / 2];
    const passo = 0.04;
    for (const q of t) {
      if (q.s < 0.17) continue;
      const largo = Math.max(0.02, q.s / 2 - tratto - 0.035);
      const si = Array.from({ length: Math.floor((q.a - q.da) / passo) }, (_, i) => {
        const u = Math.round((q.da + i * passo + margine + cu) * k);
        for (let v = Math.round((q.c - largo + margine + cv) * k); v <= (q.c + largo + margine + cv) * k; v++) {
          const [x, y] = orizzontali ? [u, v] : [v, u];
          if (x >= 0 && y >= 0 && x < w && y < h && nero[y * w + x]) return true;
        }
        return false;
      });
      for (let i = 0; i < si.length; i++) {
        if (!si[i]) continue;
        let [fine, no] = [i, 0];
        for (let j = i + 1; j < si.length && no < 3; j++) if (si[j]) [fine, no] = [j, 0]; else no++;
        const [da, a] = [q.da + i * passo, q.da + fine * passo];
        i = fine;
        // troppo lungo: non è un vetro, è un muro pieno
        if (a - da < 0.55 || a - da > 4) continue;
        // dove ci sono le due linee marcate c'è il muro, non il vetro
        if (forti[orizzontali ? 0 : 1].some((m) => Math.abs(m.c - q.c) < 0.12 && comune(m, { ...q, da, a }) > (a - da) * 0.4)) continue;
        const sopra = q.buchi.filter((b) => Math.min(b.a, a) - Math.max(b.da, da) > 0.1);
        if (sopra.some((b) => b.tipo === 'porta' && b.a - b.da < (a - da) * 0.5)) continue;
        q.buchi = [...q.buchi.filter((b) => !sopra.includes(b)), { da, a, tipo: 'finestra' }];
      }
    }
  };
  if (soglie) {
    inMezzo(tx, true);
    inMezzo(tz, false);
    croci(tx, true);
    croci(tz, false);
  }
  // tratti corti che non toccano niente: mobili, scritte, frecce
  const veri = (t: Tratto[]) => t.filter((q) => !t.some((m) => m !== q && m.a - m.da > (q.a - q.da) * 1.02 && Math.abs(m.c - q.c) < (m.s + q.s) / 2 + 0.06 && comune(m, q) > (q.a - q.da) * 0.8)).filter((q) => q.a - q.da > 0.25 && ((q.tocca[0] && q.tocca[1]) || ((q.tocca[0] || q.tocca[1]) && (!soglie || q.a - q.da > 1.05)) || q.a - q.da > 1.2));
  const muri: Muro[] = [];
  const aperture: Apertura[] = [];
  const n = (v: number) => Math.round(v * 1000) / 1000;
  for (const [t, orizzontale] of [[veri(tx), true], [veri(tz), false]] as const)
    for (const q of t) {
      for (const b of q.buchi) if (b.a - b.da >= (soglie ? 0.5 : 0.4)) aperture.push({ muro: muri.length, da: n(b.da - q.da), l: n(b.a - b.da), tipo: b.tipo });
      muri.push({ a: orizzontale ? [n(q.da), n(q.c)] : [n(q.c), n(q.da)], b: orizzontale ? [n(q.a), n(q.c)] : [n(q.c), n(q.a)], s: n(Math.min(0.5, Math.max(0.06, q.s))) });
    }
  chiudiAngoli(muri, aperture);
  let piano: Piano = { l, p, muri, aperture, nomi: [] };
  let tagliati = 0;
  // se il contorno non si chiude le stanze "scappano" fuori: si aggiunge il perimetro
  const area = new Mappa(piano).vani.reduce((s, v) => s + v.area, 0);
  if (area < l * p * 0.45) {
    const s = 0.12;
    const [a, b] = [(l - s) / 2, (p - s) / 2];
    const lato = (da: [number, number], al: [number, number]): Muro[] => {
      const ce = muri.reduce((t, m) => {
        const vicino = da[0] === al[0] ? Math.abs(m.a[0] - da[0]) < 0.3 && Math.abs(m.b[0] - da[0]) < 0.3 : Math.abs(m.a[1] - da[1]) < 0.3 && Math.abs(m.b[1] - da[1]) < 0.3;
        return t + (vicino ? Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]) : 0);
      }, 0);
      return ce > Math.hypot(al[0] - da[0], al[1] - da[1]) * 0.9 ? [] : [{ a: da, b: al, s }];
    };
    const lati = [lato([-a, -b], [a, -b]), lato([-a, b], [a, b]), lato([-a, -b], [-a, b]), lato([a, -b], [a, b])];
    // il minor numero di lati che basta a chiudere: il perimetro intero di una pianta a gradini inventerebbe stanze
    const prove = Array.from({ length: 15 }, (_, i) => lati.filter((x, j) => (i + 1) & (1 << j) && x.length)).sort((x, y) => x.length - y.length);
    const con = (x: Muro[][]): Piano => ({ ...piano, muri: [...muri, ...x.flat()] });
    const scelti = (prove.find((x) => x.length && new Mappa(con(x)).vani.reduce((s, v) => s + v.area, 0) >= l * p * 0.45) ?? lati).flat();
    // un lato aggiunto si ferma all'ultimo muro che tocca: oltre sarebbe un moncone nel vuoto
    const nuovi = scelti.map((m): Muro => {
      const k = m.a[0] === m.b[0] ? 1 : 0;
      const tocchi = [...muri, ...scelti].filter((v) => v !== m && Math.min(v.a[1 - k], v.b[1 - k]) - 0.35 < m.a[1 - k] && Math.max(v.a[1 - k], v.b[1 - k]) + 0.35 > m.a[1 - k]).flatMap((v) => [v.a[k], v.b[k]]);
      if (tocchi.length < 2) return m;
      const [da, al] = [Math.max(m.a[k], Math.min(...tocchi)), Math.min(m.b[k], Math.max(...tocchi))];
      return k ? { ...m, a: [m.a[0], da], b: [m.b[0], al] } : { ...m, a: [da, m.a[1]], b: [al, m.b[1]] };
    });
    piano = con([nuovi]);
    tagliati = nuovi.reduce((s, m) => s + Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]), 0);
  }
  piano = ricentra(piano).piano;
  return { piano, voto: sensata(piano, tagliati) };
  }
}

/** Due muri che si fermano poco prima dello stesso angolo si allungano fino a toccarsi */
function chiudiAngoli(muri: Muro[], aperture: Apertura[]) {
  const liberi = muri.flatMap((m) => {
    const k = m.a[0] === m.b[0] ? 1 : 0;
    return (['a', 'b'] as const).filter((e) => !muri.some((v) => v !== m && (v.a[0] === v.b[0] ? 1 : 0) !== k && Math.abs(v.a[k] - m[e][k]) < 0.3 && Math.min(v.a[1 - k], v.b[1 - k]) - 0.3 < m[e][1 - k] && Math.max(v.a[1 - k], v.b[1 - k]) + 0.3 > m[e][1 - k])).map((e) => ({ m, e, k }));
  });
  for (const o of liberi.filter((q) => !q.k)) {
    const verso = (q: { m: Muro; e: 'a' | 'b' }) => (q.e === 'b' ? 1 : -1);
    const v = liberi.find((q) => {
      const [dx, dz] = [(q.m.a[0] - o.m[o.e][0]) * verso(o), (o.m.a[1] - q.m[q.e][1]) * verso(q)];
      return q.k && dx > -0.3 && dx < 1.3 && dz > -0.3 && dz < 1.3;
    });
    if (!v) continue;
    const angolo: [number, number] = [v.m.a[0], o.m.a[1]];
    for (const q of [o, v]) {
      // porte e finestre si misurano dall'inizio del muro: se si sposta quello, si spostano anche loro
      if (q.e === 'a') for (const f of aperture) if (muri[f.muro] === q.m) f.da += q.m.a[q.k] - angolo[q.k];
      q.m[q.e] = [...angolo];
    }
  }
}

/** Quanto una lettura somiglia a una pianta vera: stanze chiuse che riempiono lo spazio, niente muri nel vuoto né doppioni */
function sensata(piano: Piano, aggiunti: number): number {
  if (!piano.muri.length) return -9;
  const { vani } = new Mappa(piano);
  const lungo = (m: Muro) => Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
  const totale = piano.muri.reduce((s, m) => s + lungo(m), 0);
  const verso = (m: Muro) => (m.a[0] === m.b[0] ? 1 : 0);
  let [vuoto, doppi] = [0, 0];
  for (const m of piano.muri) {
    const k = verso(m);
    for (const e of [m.a, m.b]) if (!piano.muri.some((v) => v !== m && verso(v) !== k && Math.abs(v.a[k] - e[k]) < v.s / 2 + 0.15 && Math.min(v.a[1 - k], v.b[1 - k]) - 0.2 < e[1 - k] && Math.max(v.a[1 - k], v.b[1 - k]) + 0.2 > e[1 - k])) vuoto++;
    if (piano.muri.some((v) => v !== m && verso(v) === k && Math.abs(v.a[1 - k] - m.a[1 - k]) < 0.7 && Math.min(v.b[k], m.b[k]) - Math.max(v.a[k], m.a[k]) > lungo(m) * 0.5)) doppi += lungo(m);
  }
  const piccoli = vani.filter((v) => v.area < 1.5 || Math.min(v.l, v.p) < 0.8).length;
  const buchi = piano.aperture.filter((q) => q.tipo === 'varco').length;
  return Math.min(0.8, vani.reduce((s, v) => s + v.area, 0) / (piano.l * piano.p)) + Math.min(6, vani.length) * 0.02 - (vuoto / piano.muri.length) * 0.5 - (doppi / totale) * 0.8 - piccoli * 0.06 - buchi * 0.03 - (aggiunti / totale) * 0.6;
}

const giraMaschera2 = (m: Uint16Array, w: number, h: number) => {
  const t = new Uint16Array(m.length);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) t[x * h + y] = m[y * w + x];
  return t;
};

function unisciLinee(b: Barra[], scarto = 0.025, buco = 0.06): Barra[] {
  const fuori: Barra[] = [];
  for (const q of [...b].sort((p, r) => p.da - r.da)) {
    const p = fuori.find((r) => Math.abs(r.c - q.c) < scarto && q.da - r.a < buco);
    if (p) p.a = Math.max(p.a, q.a);
    else fuori.push({ ...q });
  }
  return fuori;
}

/** La parte di foto coperta dal foglio: fuori ci sono il tavolo e il bordo della carta, che non sono muri */
function foglio({ px, w, h }: Grigi): Uint8Array {
  const passo = Math.max(1, Math.round(Math.max(w, h) / 220));
  const [W, H] = [Math.floor(w / passo), Math.floor(h / passo)];
  // il più chiaro dei dintorni: l'inchiostro sparisce e resta la carta
  let c = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) c[y * W + x] = px[Math.min(h - 1, y * passo) * w + x * passo];
  const largo = 4;
  for (const [dx, dy] of [[1, 0], [0, 1]]) {
    const n = new Uint8Array(c.length);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
      for (let k = -largo; k <= largo; k++) {
        const [u, v] = [x + dx * k, y + dy * k];
        if (u >= 0 && v >= 0 && u < W && v < H) n[y * W + x] = Math.max(n[y * W + x], c[v * W + u]);
      }
    c = n;
  }
  // dove la luce cala di colpo finisce il foglio; un'ombra è più graduale o più leggera
  const salto = c.map((v, i) => {
    const [x, y] = [i % W, Math.floor(i / W)];
    let [meno, piu] = [v, v];
    for (const [a, b] of [[-2, 0], [2, 0], [0, -2], [0, 2]]) {
      const [u, z] = [x + a, y + b];
      if (u < 0 || z < 0 || u >= W || z >= H) continue;
      meno = Math.min(meno, c[z * W + u]);
      piu = Math.max(piu, c[z * W + u]);
    }
    return Number(meno < piu * 0.68);
  });
  const dentro = new Uint8Array(W * H);
  const coda = [Math.floor(H / 2) * W + Math.floor(W / 2)];
  dentro[coda[0]] = 1;
  while (coda.length) {
    const i = coda.pop()!;
    const x = i % W;
    for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W])
      if (k >= 0 && k < c.length && !dentro[k] && !salto[k]) { dentro[k] = 1; coda.push(k); }
  }
  const fuori = new Uint8Array(w * h);
  let n = 0;
  for (const v of dentro) n += v;
  // niente tavolo intorno (o conto non riuscito): vale tutta l'immagine
  if (n > W * H * 0.97 || n < W * H * 0.2) return fuori.fill(1);
  const bordo = ingrossa(dentro.map((v) => 1 - v) as Uint8Array, W, H, largo);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) fuori[y * w + x] = 1 - bordo[Math.min(H - 1, Math.floor(y / passo)) * W + Math.min(W - 1, Math.floor(x / passo))];
  return fuori;
}

export type Quattro = [[number, number], [number, number], [number, number], [number, number]];

/** I disegni che ci sono sul foglio (per esempio due piani), da sinistra a destra. Vuoto se non si distinguono */
export function disegni(img: Grigi): Quattro[] {
  const { w, h } = img;
  const lato = Math.max(w, h);
  const nero = inchiostro(img, Math.round(lato * 0.02));
  const carta = foglio(img);
  for (let i = 0; i < nero.length; i++) if (!carta[i]) nero[i] = 0;
  const lunghi = (m: Uint8Array, minimo: number, buco = 2) => {
    const o = tratti(m, w, h, buco);
    const v = giraMaschera2(tratti(giraMaschera(m, w, h), h, w, buco), h, w);
    return m.map((x, i) => Number(x && Math.max(o[i], v[i]) > minimo)) as Uint8Array;
  };
  // via le scritte, poi si riempie lo spazio fra due linee vicine e si tolgono le linee singole: restano i muri, pieni o a doppia linea
  const r = Math.round(lato * 0.011);
  const chiuso = ingrossa(ingrossa(lunghi(nero, lato * 0.018, 0), w, h, r).map((v) => 1 - v) as Uint8Array, w, h, r).map((v) => 1 - v) as Uint8Array;
  const grossi = gruppiDi(lunghi(apri(chiuso, w, h, Math.max(4, Math.round(lato * 0.0042))), lato * 0.03), w, h);
  // linee sottili o a mano: un filo più grosse, così il tremolio non le spezza
  const sottili = gruppiDi(lunghi(ingrossa(nero, w, h, Math.max(1, Math.round(lato * 0.0016))), lato * 0.035), w, h);
  const copre = (g: Gruppo[]) => g.reduce((s, q) => s + (q.x1 - q.x0) * (q.y1 - q.y0), 0);
  // se i muri grossi sono solo un pezzetto del disegno, il disegno è fatto di linee
  const scelti = copre(grossi) > copre(sottili) * 0.75 ? grossi : sottili;
  return scelti.map((g) => quattroLati(g, w, h, lato));
}

interface Gruppo { punti: number[]; x0: number; x1: number; y0: number; y1: number }

/** Le macchie di muri staccate fra loro, da sinistra a destra, senza pezzetti e senza quello che tocca il bordo */
function gruppiDi(muri: Uint8Array, w: number, h: number): Gruppo[] {
  const lato = Math.max(w, h);
  const isole = ingrossa(muri, w, h, Math.round(lato * 0.018));
  const visti = new Uint8Array(isole.length);
  let gruppi: Gruppo[] = [];
  for (let i = 0; i < isole.length; i++) {
    if (!isole[i] || visti[i]) continue;
    const punti: number[] = [];
    const coda = [i];
    visti[i] = 1;
    let bordo = false;
    while (coda.length) {
      const j = coda.pop()!;
      const x = j % w;
      if (muri[j]) punti.push(j);
      if (x === 0 || x === w - 1 || j < w || j >= w * (h - 1)) bordo = true;
      for (const k of [x ? j - 1 : -1, x < w - 1 ? j + 1 : -1, j - w, j + w]) if (k >= 0 && k < isole.length && isole[k] && !visti[k]) { visti[k] = 1; coda.push(k); }
    }
    if (bordo || punti.length < lato * 0.1) continue;
    const { x0, x1, y0, y1 } = estremi(punti, w);
    gruppi.push({ punti, x0, x1, y0, y1 });
  }
  // pezzi vicini o uno dentro l'altro sono lo stesso disegno
  const aria = lato * 0.03;
  for (let i = 0; i < gruppi.length; i++) {
    const a = gruppi[i];
    const j = gruppi.findIndex((b, k) => k > i && b.x0 < a.x1 + aria && b.x1 > a.x0 - aria && b.y0 < a.y1 + aria && b.y1 > a.y0 - aria);
    if (j < 0) continue;
    const b = gruppi[j];
    gruppi[i] = { punti: a.punti.concat(b.punti), x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), y0: Math.min(a.y0, b.y0), y1: Math.max(a.y1, b.y1) };
    gruppi.splice(j, 1);
    i = -1;
  }
  gruppi = gruppi.filter((g) => g.x1 - g.x0 > w * 0.12 && g.y1 - g.y0 > h * 0.12 && g.punti.length > lato);
  const area = (g: Gruppo) => (g.x1 - g.x0) * (g.y1 - g.y0);
  const grande = Math.max(0, ...gruppi.map(area));
  return gruppi
    .filter((g) => area(g) > grande * 0.25)
    .sort((a, b) => a.x0 - b.x0);
}

/** I quattro lati del disegno e dove si incrociano */
function quattroLati(g: Gruppo, w: number, h: number, lato: number): Quattro {
  const { x0, x1, y0, y1 } = g;
  // il primo e l'ultimo pixel di ogni riga e di ogni colonna
  const [sx, dx] = [new Map<number, number>(), new Map<number, number>()];
  const [su, giu] = [new Map<number, number>(), new Map<number, number>()];
  for (const j of g.punti) {
    const x = j % w;
    const y = (j - x) / w;
    sx.set(y, Math.min(sx.get(y) ?? x, x));
    dx.set(y, Math.max(dx.get(y) ?? x, x));
    su.set(x, Math.min(su.get(x) ?? y, y));
    giu.set(x, Math.max(giu.get(x) ?? y, y));
  }
  const [s, d] = [lato4(sx, -1, y0, y1, lato), lato4(dx, 1, y0, y1, lato)];
  const [a, b] = [lato4(su, -1, x0, x1, lato), lato4(giu, 1, x0, x1, lato)];
  // x = m·y + q dei lati, y = n·x + r di sopra e sotto
  const angolo = (v: Retta, o: Retta): [number, number] => {
    const y = (o.m * v.q + o.q) / (1 - o.m * v.m);
    return [Math.min(1, Math.max(0, (v.m * y + v.q) / w)), Math.min(1, Math.max(0, y / h))];
  };
  return [angolo(s, b), angolo(d, b), angolo(d, a), angolo(s, a)] as Quattro;
}

interface Retta { m: number; q: number }

/** La retta che segue più a lungo un lato del disegno, portata in fuori se una parte sporge davvero (i mozziconi dei muri vicini no) */
function lato4(profilo: Map<number, number>, verso: 1 | -1, da: number, a: number, lato: number): Retta {
  const p = [...profilo].filter(([k]) => k >= da && k <= a);
  const passo = Math.max(1, Math.floor(p.length / 70));
  const pochi = p.filter((_, i) => i % passo === 0);
  const tol = lato * 0.003;
  let meglio: Retta & { n: number } = { m: 0, q: verso > 0 ? Math.max(...p.map((x) => x[1])) : Math.min(...p.map((x) => x[1])), n: 0 };
  for (let i = 0; i < pochi.length; i++)
    for (let j = i + 1; j < pochi.length; j++) {
      if (pochi[j][0] - pochi[i][0] === 0) continue;
      const m = (pochi[j][1] - pochi[i][1]) / (pochi[j][0] - pochi[i][0]);
      if (Math.abs(m) > 0.2) continue;
      const q = pochi[i][1] - m * pochi[i][0];
      let n = 0;
      for (const [k, v] of pochi) if (Math.abs(v - m * k - q) < tol) n++;
      if (n > meglio.n) meglio = { m, q, n };
    }
  const fuori = p.map(([k, v]) => (v - meglio.m * k - meglio.q) * verso).sort((x, y) => y - x);
  const sporge = fuori[Math.floor(fuori.length * 0.12)];
  return { m: meglio.m, q: meglio.q + (sporge > tol * 2 ? sporge * verso : 0) };
}

function estremi(punti: Iterable<number>, w: number) {
  const angoli = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => ({ a, b, v: -Infinity, x: 0, y: 0 }));
  let [x0, x1, y0, y1] = [Infinity, 0, Infinity, 0];
  for (const j of punti) {
    const x = j % w;
    const y = (j - x) / w;
    x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    for (const e of angoli) if (e.a * x + e.b * y > e.v) { e.v = e.a * x + e.b * y; e.x = x; e.y = y; }
  }
  return { angoli, x0, x1, y0, y1 };
}

function quattro({ angoli, x0, x1, y0, y1 }: ReturnType<typeof estremi>, w: number, h: number): Quattro {
  const area = Math.abs(angoli.reduce((s, e, i) => { const q = angoli[(i + 1) % 4]; return s + e.x * q.y - q.x * e.y; }, 0)) / 2;
  // pianta a L o con un pezzo sporgente: meglio il rettangolo che la contiene tutta
  const quad = area > (x1 - x0) * (y1 - y0) * 0.9 || quasiRettangolo(angoli) ? angoli.map((e) => [e.x, e.y]) : [[x0, y1], [x1, y1], [x1, y0], [x0, y0]];
  return quad.map(([x, y]) => [x / w, y / h]) as Quattro;
}

/** Dove sta lo studio nell'immagine: basso sx, basso dx, alto dx, alto sx (0–1). È una proposta, la conferma chi carica */
export function angoliProposti(img: Grigi): Quattro {
  const { w, h } = img;
  const lato = Math.max(w, h);
  const nero = inchiostro(img, Math.round(lato * 0.07));
  const carta = foglio(img);
  for (let i = 0; i < nero.length; i++) if (!carta[i]) nero[i] = 0;
  const lunghi = (m: Uint8Array, minimo: number) => {
    const o = tratti(m, w, h, 2);
    const v = giraMaschera2(tratti(giraMaschera(m, w, h), h, w, 2), h, w);
    const s = new Uint8Array(m.length);
    let n = 0;
    // fuori il bordo: spesso è l'ombra o il tavolo
    const b = Math.round(lato * 0.006);
    for (let y = b; y < h - b; y++) for (let x = b; x < w - b; x++) if (m[y * w + x] && Math.max(o[y * w + x], v[y * w + x]) > minimo) n += s[y * w + x] = 1;
    return { s, n };
  };
  // prima i muri pieni, che non si confondono con le linee di quota
  let trovati = lunghi(apri(nero, w, h, Math.max(3, Math.round(lato * 0.006))), lato * 0.05);
  if (trovati.n < lato * lato * 0.004) trovati = lunghi(nero, lato * 0.07);
  const base: Quattro = [[0.05, 0.95], [0.95, 0.95], [0.95, 0.05], [0.05, 0.05]];
  if (trovati.n < lato) return base;
  const punti: number[] = [];
  trovati.s.forEach((v, i) => v && punti.push(i));
  const e = estremi(punti, w);
  return e.x1 - e.x0 < w * 0.2 || e.y1 - e.y0 < h * 0.2 ? base : quattro(e, w, h);
}

function quasiRettangolo(e: { x: number; y: number }[]): boolean {
  return e.every((p, i) => {
    const [a, b] = [e[(i + 1) % 4], e[(i + 3) % 4]];
    const [ux, uy, vx, vy] = [a.x - p.x, a.y - p.y, b.x - p.x, b.y - p.y];
    return Math.abs((ux * vx + uy * vy) / (Math.hypot(ux, uy) * Math.hypot(vx, vy) || 1)) < 0.22;
  });
}

/** Raddrizza la parte di immagine fra i quattro angoli: ne esce una vista dall'alto di l × p metri più il margine */
export function raddrizza(img: Grigi, q: Quattro, l: number, p: number, margine: number, k: number): Grigi {
  const [w, h] = [Math.round((l + 2 * margine) * k), Math.round((p + 2 * margine) * k)];
  const da = [[margine, margine + p], [margine + l, margine + p], [margine + l, margine], [margine, margine]].map(([x, y]) => [x * k, y * k]);
  const m = risolvi(da.flatMap(([x, y], i) => {
    const [u, v] = [q[i][0] * img.w, q[i][1] * img.h];
    return [[x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]];
  }));
  const px = new Uint8Array(w * h).fill(255);
  if (!m) return { px, w, h };
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const d = m[6] * x + m[7] * y + 1;
      const [u, v] = [(m[0] * x + m[1] * y + m[2]) / d, (m[3] * x + m[4] * y + m[5]) / d];
      const [i, j] = [Math.floor(u), Math.floor(v)];
      if (i < 0 || j < 0 || i >= img.w - 1 || j >= img.h - 1) continue;
      const [a, b, o] = [u - i, v - j, j * img.w + i];
      px[y * w + x] = (img.px[o] * (1 - a) + img.px[o + 1] * a) * (1 - b) + (img.px[o + img.w] * (1 - a) + img.px[o + img.w + 1] * a) * b;
    }
  return { px, w, h };
}
