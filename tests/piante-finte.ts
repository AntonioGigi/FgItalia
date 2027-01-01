/**
 * Banco di prova per chi legge le piantine: disegna piante inventate di cui si sa già tutto, le "fotografa" storte e con le ombre, e dà un voto alla lettura.
 * Uso lungo, con gli errori peggiori: node scripts/banco-piante.mjs 80
 */
import { angoliProposti, disegni, leggiPianta, raddrizza, type Grigi, type Quattro } from '../src/lib/leggi-pianta';
import { Mappa, metti, pezzi, ricentra, type Muro, type Piano } from '../src/lib/piano';
import { risolvi } from '../src/lib/studio';

export const STILI = ['pieno', 'doppia', 'marcata', 'catasto', 'schizzo'] as const;
export type Stile = (typeof STILI)[number];

export function caso(seme: number) {
  let s = (seme * 2654435761) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Uno studio plausibile: rettangolo o L, diviso in stanze, con porte e finestre */
export function inventa(a: () => number): Piano {
  const fra = (x: number, y: number) => x + a() * (y - x);
  const cm = (v: number) => Math.round(v * 20) / 20;
  const [W, D] = [cm(fra(6, 14)), cm(fra(5, 10))];
  const [fuori, dentro] = [cm(fra(0.2, 0.35)), a() < 0.5 ? 0.1 : 0.15];
  const muri: Muro[] = [];
  const muro = (x0: number, z0: number, x1: number, z1: number, sp: number) => muri.push({ a: [x0, z0], b: [x1, z1], s: sp });
  const dividi = (x0: number, z0: number, x1: number, z1: number, giro: number) => {
    const [l, p] = [x1 - x0, z1 - z0];
    if (giro > 3 || l * p < 14 || (l * p < 28 && a() < 0.35)) return;
    if (l > p) {
      const x = cm(x0 + l * fra(0.3, 0.7));
      if (x - x0 < 1.7 || x1 - x < 1.7) return;
      muro(x, z0, x, z1, dentro);
      dividi(x0, z0, x, z1, giro + 1);
      dividi(x, z0, x1, z1, giro + 1);
    } else {
      const z = cm(z0 + p * fra(0.3, 0.7));
      if (z - z0 < 1.7 || z1 - z < 1.7) return;
      muro(x0, z, x1, z, dentro);
      dividi(x0, z0, x1, z, giro + 1);
      dividi(x0, z, x1, z1, giro + 1);
    }
  };
  let esterni: number;
  if (a() < 0.3) {
    // a L
    const [w, d] = [cm(W * fra(0.4, 0.7)), cm(D * fra(0.45, 0.65))];
    muro(0, 0, W, 0, fuori); muro(0, 0, 0, D, fuori); muro(W, 0, W, d, fuori); muro(w, d, W, d, fuori); muro(w, d, w, D, fuori); muro(0, D, w, D, fuori);
    esterni = 6;
    muro(0, d, w, d, dentro);
    dividi(0, 0, W, d, 1);
    dividi(0, d, w, D, 1);
  } else {
    muro(0, 0, W, 0, fuori); muro(0, D, W, D, fuori); muro(0, 0, 0, D, fuori); muro(W, 0, W, D, fuori);
    esterni = 4;
    dividi(0, 0, W, D, 0);
  }
  let piano: Piano = ricentra({ l: W, p: D, muri, aperture: [], nomi: [] }).piano;
  const prova = (i: number, tipo: 'porta' | 'finestra', largo: number) => {
    const m = piano.muri[i];
    const n = Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
    const k = m.a[0] === m.b[0] ? 1 : 0;
    for (let t = 0; t < 12; t++) {
      const d = fra(largo / 2 + 0.3, n - largo / 2 - 0.3);
      if (n < largo + 0.7) return;
      // lontano dagli incroci con gli altri muri
      const qui = m.a[k] + d;
      if (piano.muri.some((v, j) => j !== i && Math.abs(v.a[1 - k] - v.b[1 - k]) > 0.01 && Math.abs(v.a[k] - qui) < largo / 2 + 0.25 && Math.min(v.a[1 - k], v.b[1 - k]) < m.a[1 - k] + 0.2 && Math.max(v.a[1 - k], v.b[1 - k]) > m.a[1 - k] - 0.2)) continue;
      if (piano.aperture.some((q) => q.muro === i && Math.abs(q.da + q.l / 2 - d) < (q.l + largo) / 2 + 0.3)) continue;
      const nuovo = metti(piano, i, d, tipo);
      if (!nuovo) continue;
      const q = nuovo.aperture.at(-1)!;
      nuovo.aperture[nuovo.aperture.length - 1] = { ...q, da: d - largo / 2, l: largo };
      piano = nuovo;
      return;
    }
  };
  for (let i = esterni; i < muri.length; i++) prova(i, 'porta', cm(fra(0.75, 0.95)));
  prova(Math.floor(a() * esterni), 'porta', 0.95);
  for (let i = 0; i < esterni; i++) for (let k = 0; k < 2; k++) if (a() < 0.7) prova(i, 'finestra', cm(fra(0.9, 1.9)));
  return piano;
}

/** Il disegno visto dritto: 1 = bianco, 0 = nero. Attorno c'è un metro e mezzo di carta */
function disegna(piano: Piano, stile: Stile, a: () => number, k: number) {
  const aria = 1.5;
  const [w, h] = [Math.round((piano.l + 2 * aria) * k), Math.round((piano.p + 2 * aria) * k)];
  const px = new Float32Array(w * h).fill(1);
  const X = (x: number) => (x + piano.l / 2 + aria) * k;
  const Y = (z: number) => (z + piano.p / 2 + aria) * k;
  const linea = (x0: number, z0: number, x1: number, z1: number, s: number, tono = 0.1, trema = 0) => {
    const n = Math.max(1, Math.hypot(x1 - x0, z1 - z0) * k);
    const r = (s * k) / 2;
    const [f1, f2] = [a() * 6, a() * 6];
    for (let i = 0; i <= n; i += 0.5) {
      const t = i / n;
      const o = trema * (Math.sin(t * n * 0.021 + f1) + 0.6 * Math.sin(t * n * 0.057 + f2)) * k;
      const [nx, nz] = [-(z1 - z0) / (n / k), (x1 - x0) / (n / k)];
      const [cx, cy] = [X(x0 + (x1 - x0) * t) + nx * o, Y(z0 + (z1 - z0) * t) + nz * o];
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) if (x >= 0 && y >= 0 && x < w && y < h) px[y * w + x] = Math.min(px[y * w + x], tono);
    }
  };
  const fine = 0.018;
  const tratto = stile === 'doppia' ? 0.02 : 0.055;
  if (stile === 'schizzo') {
    for (const q of pezzi(piano)) {
      const [ca, sa] = [Math.cos((q.r * Math.PI) / 180), -Math.sin((q.r * Math.PI) / 180)];
      const [u, v] = [(ca * q.l) / 2, (sa * q.l) / 2];
      if (q.tipo === 'pieno') linea(q.x - u, q.z - v, q.x + u, q.z + v, 0.035, 0.2, 0.018);
      if (q.tipo === 'finestra') for (const o of [-0.07, 0.07]) linea(q.x - u - sa * o, q.z - v + ca * o, q.x + u - sa * o, q.z + v + ca * o, 0.03, 0.2, 0.01);
    }
  } else {
    const m = new Uint8Array(w * h);
    const tutti = pezzi(piano);
    for (const q of tutti) {
      if (q.tipo !== 'pieno') continue;
      const [l, p] = Math.abs(Math.sin((q.r * Math.PI) / 180)) > 0.5 ? [q.p, q.l] : [q.l, q.p];
      for (let y = Math.round(Y(q.z - p / 2)); y < Y(q.z + p / 2); y++) for (let x = Math.round(X(q.x - l / 2)); x < X(q.x + l / 2); x++) m[y * w + x] = 1;
    }
    const t = Math.max(1, Math.round(tratto * k));
    for (let y = t; y < h - t; y++)
      for (let x = t; x < w - t; x++) {
        if (!m[y * w + x]) continue;
        // a doppia linea si disegna solo il contorno
        const dentro = stile !== 'pieno' && m[(y - t) * w + x] && m[(y + t) * w + x] && m[y * w + x - t] && m[y * w + x + t] && m[(y - t) * w + x - t] && m[(y + t) * w + x + t] && m[(y - t) * w + x + t] && m[(y + t) * w + x - t];
        if (!dentro) px[y * w + x] = 0.08;
      }
    for (const q of tutti) {
      if (q.tipo === 'pieno') continue;
      const [ca, sa] = [Math.cos((q.r * Math.PI) / 180), -Math.sin((q.r * Math.PI) / 180)];
      const punto = (u: number, v: number): [number, number] => [q.x + ca * u - sa * v, q.z + sa * u + ca * v];
      const tira = (u0: number, v0: number, u1: number, v1: number, s = fine) => linea(...punto(u0, v0), ...punto(u1, v1), s);
      const [L, P] = [q.l / 2, q.p / 2];
      if (q.tipo === 'finestra') {
        for (const v of [-P + fine, P - fine]) tira(-L, v, L, v);
        for (const v of stile === 'pieno' ? [0] : [-0.02, 0.02]) tira(-L, v, L, v, stile === 'catasto' ? 0.03 : fine);
      } else if (stile === 'catasto') {
        for (const v of [-P + fine, P - fine]) tira(-L, v, L, v);
        tira(0, -P - 0.28, 0, P + 0.28);
      } else {
        const verso = a() < 0.5 ? 1 : -1;
        tira(-L, 0, -L, verso * q.l);
        for (let g = 0; g < 90; g += 3) {
          const [g0, g1] = [(g * Math.PI) / 180, ((g + 3) * Math.PI) / 180];
          tira(-L + Math.sin(g0) * q.l, verso * Math.cos(g0) * q.l, -L + Math.sin(g1) * q.l, verso * Math.cos(g1) * q.l);
        }
      }
    }
  }
  // arredi, scritte e una quota: non sono muri
  for (const v of new Mappa(piano).vani) {
    const [l, p] = a() < 0.5 ? [0.7, 1.9] : [1.9, 0.7];
    if (stile !== 'schizzo' && a() < 0.7 && v.l > l + 1 && v.p > p + 1) {
      const [x, z] = [v.x - v.l / 2 + l / 2 + 0.35, v.z - v.p / 2 + p / 2 + 0.35];
      linea(x - l / 2, z - p / 2, x + l / 2, z - p / 2, fine); linea(x - l / 2, z + p / 2, x + l / 2, z + p / 2, fine);
      linea(x - l / 2, z - p / 2, x - l / 2, z + p / 2, fine); linea(x + l / 2, z - p / 2, x + l / 2, z + p / 2, fine);
    }
    const g = Math.min(0.24, v.l / 9);
    for (let i = 0; i < 6; i++) {
      const x = v.x + (i - 3) * g * 0.85;
      if (a() < 0.8) linea(x, v.z, x, v.z + g, 0.03);
      if (a() < 0.5) linea(x, v.z, x + g * 0.5, v.z, 0.03);
      if (a() < 0.5) linea(x, v.z + g, x + g * 0.5, v.z + g / 2, 0.03);
    }
  }
  if (a() < 0.5 && stile !== 'schizzo') linea(-piano.l / 2, -piano.p / 2 - 0.7, piano.l / 2, -piano.p / 2 - 0.7, fine);
  return { px, w, h, aria };
}

/** La foto: prospettiva, tavolo scuro, ombra, sfocatura e grana. Ritorna anche dove sono davvero gli angoli dello studio */
export function fotografa(piano: Piano, stile: Stile, a: () => number, pulita: boolean): { img: Grigi; veri: Quattro } {
  const k = 90;
  const d = disegna(piano, stile, a, k);
  const lungo = 1000 + a() * 500;
  const f = lungo / Math.max(d.w, d.h);
  const bordo = pulita ? 0 : 0.06;
  const [w, h] = [Math.round(d.w * f * (1 + 2 * bordo)), Math.round(d.h * f * (1 + 2 * bordo))];
  const storto = () => (pulita ? 0 : (a() - 0.5) * 0.07);
  const angoli = [[0, 1], [1, 1], [1, 0], [0, 0]].map(([x, y]) => [(bordo + x * (1 - 2 * bordo) + storto()) * w, (bordo + y * (1 - 2 * bordo) + storto()) * h]);
  const quadro = [[0, d.h], [d.w, d.h], [d.w, 0], [0, 0]];
  const verso = (da: number[][], al: number[][]) => risolvi(da.flatMap(([x, y], i) => [[x, y, 1, 0, 0, 0, -al[i][0] * x, -al[i][0] * y, al[i][0]], [0, 0, 0, x, y, 1, -al[i][1] * x, -al[i][1] * y, al[i][1]]]))!;
  const va = (m: number[], x: number, y: number) => { const q = m[6] * x + m[7] * y + 1; return [(m[0] * x + m[1] * y + m[2]) / q, (m[3] * x + m[4] * y + m[5]) / q]; };
  const [indietro, avanti] = [verso(angoli, quadro), verso(quadro, angoli)];
  const px = new Uint8Array(w * h);
  const [luce, pend, taglio] = [0.72 + a() * 0.25, (a() - 0.5) * 0.35, a() * 1.4];
  const ombra = !pulita && a() < 0.6;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      let v = 0;
      let carta = false;
      for (const [ox, oy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]]) {
        const [i, j] = va(indietro, x + ox, y + oy);
        if (i >= 0 && j >= 0 && i < d.w && j < d.h) { v += d.px[Math.floor(j) * d.w + Math.floor(i)]; carta = true; } else v += 0.28;
      }
      let g = (v / 4) * (pulita ? 1 : luce + pend * (x / w - 0.5));
      if (ombra && carta) { const s = x / w + (y / h) * 0.6 - taglio; g *= s > 0.03 ? 0.72 : s > 0 ? 1 - (s / 0.03) * 0.28 : 1; }
      px[y * w + x] = Math.max(0, Math.min(255, g * 245 + (pulita ? 0 : (a() - 0.5) * 12)));
    }
  const [L, P] = [(piano.l * k) / 2, (piano.p * k) / 2];
  const veri = [[-L, P], [L, P], [L, -P], [-L, -P]].map(([x, y]) => { const [i, j] = va(avanti, d.w / 2 + x, d.h / 2 + y); return [i / w, j / h]; }) as Quattro;
  return { img: { px, w, h }, veri };
}

/** Voti da 0 a 1: stanze (forma e posto), aperture (tipo e posto), angoli trovati da soli */
export function voto(vero: Piano, letto: Piano) {
  const [a, b] = [new Mappa(vero), new Mappa(letto)];
  const insieme = new Map<string, number>();
  const [na, nb] = [new Map<number, number>(), new Map<number, number>()];
  const piu = <T>(m: Map<T, number>, k: T) => m.set(k, (m.get(k) ?? 0) + 1);
  for (let x = -vero.l / 2; x < vero.l / 2; x += 0.1)
    for (let z = -vero.p / 2; z < vero.p / 2; z += 0.1) {
      const [u, v] = [a.vanoIn(x, z)?.n, b.vanoIn(x, z)?.n];
      if (u) piu(na, u);
      if (v) piu(nb, v);
      if (u && v) piu(insieme, `${u} ${v}`);
    }
  let somma = 0;
  for (const [u, n] of na) somma += Math.max(0, ...[...nb].map(([v, m]) => { const c = insieme.get(`${u} ${v}`) ?? 0; return c / (n + m - c); }));
  const stanze = somma / Math.max(na.size, nb.size, 1);
  const fori = (p: Piano) => pezzi(p).filter((q) => q.tipo !== 'pieno').map((q) => ({ ...q, tipo: q.tipo === 'varco' ? 'porta' : q.tipo }));
  const [fa, fb] = [fori(vero), fori(letto)];
  const liberi = [...fb];
  let presi = 0;
  for (const q of fa) {
    const i = liberi.findIndex((r) => r.tipo === q.tipo && Math.hypot(r.x - q.x, r.z - q.z) < 0.45);
    if (i >= 0) { presi++; liberi.splice(i, 1); }
  }
  return { stanze, aperture: fa.length + fb.length ? (2 * presi) / (fa.length + fb.length) : 1 };
}

export function prova(seme: number) {
  const a = caso(seme);
  const stile = STILI[seme % STILI.length];
  const vero = inventa(a);
  const { img, veri } = fotografa(vero, stile, a, seme % 3 === 0);
  const [l, p, m] = [vero.l, vero.p, 0.35];
  const trovati = disegni(img);
  const proposti = trovati[0] ?? angoliProposti(img);
  const errore = Math.max(...veri.map(([x, y], i) => Math.hypot((x - proposti[i][0]) * img.w, (y - proposti[i][1]) * img.h))) / Math.hypot(img.w, img.h);
  const k = Math.min(100, 1500 / Math.max(l, p));
  // l'utente conferma gli angoli: qui si misura la lettura con quelli giusti
  const letto = leggiPianta(raddrizza(img, veri, l, p, m, k), l, p, m);
  return { seme, stile, pulita: seme % 3 === 0, vero, letto, img, veri, proposti, disegni: trovati.length, angoli: errore < 0.025 ? 1 : 0, ...voto(vero, letto) };
}
