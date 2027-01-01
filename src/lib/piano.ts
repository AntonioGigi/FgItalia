/**
 * Uno studio con più stanze: muri, porte e finestre in metri (x = larghezza, z = profondità, origine al centro).
 * Le stanze non si disegnano: si ricavano dai muri, così basta spostarne uno e misure e superfici si aggiornano da sole.
 */
import { siToccano, type Elemento, type Oggetto, type Stanza } from './studio';

export type Punto = [number, number];
export interface Muro {
  a: Punto;
  b: Punto;
  /** spessore */
  s: number;
}
export interface Apertura {
  muro: number;
  /** metri dall'inizio (a) del muro */
  da: number;
  l: number;
  tipo: 'porta' | 'varco' | 'finestra';
}
export type Suolo = Stanza['pavimento'];
/** Nome e pavimento scelti per la stanza che contiene il punto (x, z) */
export interface Nome {
  x: number;
  z: number;
  nome: string;
  pavimento?: Suolo;
}
export interface Piano {
  l: number;
  p: number;
  muri: Muro[];
  aperture: Apertura[];
  nomi: Nome[];
}
export interface Vano {
  n: number;
  nome: string;
  pavimento?: Suolo;
  /** centro: il punto più lontano dai muri */
  x: number;
  z: number;
  l: number;
  p: number;
  area: number;
}
type Rettangolo = Pick<Oggetto, 'x' | 'z' | 'r'> & Pick<Elemento, 'l' | 'p'>;

export const TIPI = ['Reception', 'Sala trattamenti', 'Palestra', 'Sala Pilates', 'Studio medico', 'Bagno', 'Spogliatoio', 'Corridoio', 'Deposito'];
export const suoloDi = (nome: string, base: Suolo): Suolo => (/palestra/i.test(nome) ? 'blu' : /bagno|spogliatoio|deposito/i.test(nome) ? 'grigio' : base);

export const lungo = (m: Muro) => Math.hypot(m.b[0] - m.a[0], m.b[1] - m.a[1]);
export const lungoMuro = (m: Muro, d: number): Punto => {
  const n = lungo(m) || 1;
  return [m.a[0] + ((m.b[0] - m.a[0]) * d) / n, m.a[1] + ((m.b[1] - m.a[1]) * d) / n];
};
export const giroMuro = (m: Muro) => (-Math.atan2(m.b[1] - m.a[1], m.b[0] - m.a[0]) * 180) / Math.PI;

export interface Pezzo extends Rettangolo {
  muro: number;
  tipo: 'pieno' | Apertura['tipo'];
}
/** Il muro diviso in tratti pieni e aperture. Agli estremi avanza di mezzo spessore, così gli angoli sono chiusi */
export function pezzi(piano: Pick<Piano, 'muri' | 'aperture'>): Pezzo[] {
  return piano.muri.flatMap((m, i) => {
    const n = lungo(m);
    const r = giroMuro(m);
    const tratto = (da: number, a: number, tipo: Pezzo['tipo']): Pezzo[] => {
      if (a - da < 0.01) return [];
      const [x, z] = lungoMuro(m, (da + a) / 2);
      return [{ muro: i, tipo, x, z, r, l: a - da, p: m.s }];
    };
    const fuori: Pezzo[] = [];
    let qui = -m.s / 2;
    for (const o of piano.aperture.filter((x) => x.muro === i).sort((x, y) => x.da - y.da)) {
      const da = Math.max(qui, o.da);
      const a = Math.min(n, o.da + o.l);
      if (a - da < 0.2) continue;
      fuori.push(...tratto(qui, da, 'pieno'), ...tratto(da, a, o.tipo));
      qui = a;
    }
    return [...fuori, ...tratto(qui, n + m.s / 2, 'pieno')];
  });
}

/** Piano ridotto a quadretti: serve a trovare le stanze, camminare e sapere in che stanza si è */
export class Mappa {
  readonly passo: number;
  readonly nx: number;
  readonly nz: number;
  readonly vani: Vano[] = [];
  readonly pezzi: Pezzo[];
  /** 0 = muro o fuori, altrimenti numero della stanza */
  readonly stanza: Uint8Array;
  private libere: Uint8Array;

  constructor(readonly piano: Piano, pavimento: Suolo = 'rovere') {
    // quanto basta a contenere tutti i muri, anche mentre se ne sposta uno
    const meta = (k: 0 | 1) => Math.max(1, ...piano.muri.flatMap((m) => [Math.abs(m.a[k]), Math.abs(m.b[k])]));
    this.passo = meta(0) * meta(1) > 100 ? 0.1 : 0.05;
    this.nx = 2 * Math.ceil(meta(0) / this.passo) + 20;
    this.nz = 2 * Math.ceil(meta(1) / this.passo) + 20;
    const { nx, nz, passo } = this;
    this.pezzi = pezzi(piano);
    const chiuse = new Uint8Array(nx * nz);
    const solide = new Uint8Array(nx * nz);
    for (const q of this.pezzi) {
      const a = (q.r * Math.PI) / 180;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const [ml, mp] = [q.l / 2, Math.max(q.p / 2, passo * 0.75)];
      const giro = Math.hypot(ml, mp);
      this.zona(q.x - giro, q.z - giro, q.x + giro, q.z + giro, (i, x, z) => {
        const [dx, dz] = [x - q.x, z - q.z];
        if (Math.abs(dx * c - dz * s) > ml + 1e-6 || Math.abs(dx * s + dz * c) > mp + 1e-6) return;
        chiuse[i] = 1;
        if (q.tipo === 'pieno' || q.tipo === 'finestra') solide[i] = 1;
      });
    }
    this.stanza = new Uint8Array(nx * nz);
    const visti = new Uint8Array(nx * nz);
    const coda = new Int32Array(nx * nz);
    const riempi = (da: number) => {
      let [testa, fine] = [0, 0];
      coda[fine++] = da;
      visti[da] = 1;
      while (testa < fine) {
        const i = coda[testa++];
        const x = i % nx;
        for (const k of [x ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, i - nx, i + nx])
          if (k >= 0 && k < visti.length && !visti[k] && !chiuse[k]) {
            visti[k] = 1;
            coda[fine++] = k;
          }
      }
      return coda.slice(0, fine);
    };
    riempi(0);
    for (let i = 0; i < visti.length; i++) {
      if (visti[i] || chiuse[i] || this.vani.length > 60) continue;
      const celle = riempi(i);
      const area = celle.length * passo * passo;
      if (area < 0.7) continue;
      this.vani.push(this.vano(celle, area, piano, pavimento));
    }
    // si cammina a un palmo dai muri, passando dalle porte
    const d = this.distanze(solide);
    this.libere = new Uint8Array(nx * nz);
    for (let i = 0; i < d.length; i++) this.libere[i] = Number(d[i] * passo >= 0.24 && (this.stanza[i] > 0 || chiuse[i] === 1));
  }

  private vano(celle: Int32Array, area: number, piano: Piano, base: Suolo): Vano {
    const n = this.vani.length + 1;
    const dentro = new Uint8Array(this.stanza.length).fill(1);
    let [x0, x1, z0, z1] = [this.nx, 0, this.nz, 0];
    for (const i of celle) {
      this.stanza[i] = n;
      dentro[i] = 0;
      const [x, z] = [i % this.nx, Math.floor(i / this.nx)];
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z);
    }
    const d = this.distanze(dentro);
    const [mx, mz] = [(x0 + x1) / 2, (z0 + z1) / 2];
    let [centro, voto] = [celle[0], -1];
    for (const i of celle) {
      // a parità di spazio attorno vince il punto più centrale
      const v = d[i] - Math.hypot((i % this.nx) - mx, Math.floor(i / this.nx) - mz) * 0.2;
      if (v > voto) [centro, voto] = [i, v];
    }
    const [l, p] = [(x1 - x0 + 1) * this.passo, (z1 - z0 + 1) * this.passo];
    const noto = piano.nomi.find((q) => this.stanza[this.cella(q.x, q.z)] === n);
    const nome = noto?.nome || nomeProbabile(l, p, area, n);
    return { n, nome, pavimento: noto?.pavimento ?? suoloDi(nome, base), ...this.punto(centro), l, p, area };
  }

  private zona(x0: number, z0: number, x1: number, z1: number, fai: (i: number, x: number, z: number) => void) {
    const [ox, oz] = [-(this.nx * this.passo) / 2, -(this.nz * this.passo) / 2];
    const lim = (v: number, n: number) => Math.min(n - 1, Math.max(0, v));
    for (let k = lim(Math.floor((z0 - oz) / this.passo), this.nz); k <= lim(Math.floor((z1 - oz) / this.passo), this.nz); k++)
      for (let j = lim(Math.floor((x0 - ox) / this.passo), this.nx); j <= lim(Math.floor((x1 - ox) / this.passo), this.nx); j++)
        fai(k * this.nx + j, ox + (j + 0.5) * this.passo, oz + (k + 0.5) * this.passo);
  }

  /** Distanza (in quadretti) dal pieno più vicino, in due passate */
  private distanze(pieno: Uint8Array): Float32Array {
    const { nx, nz } = this;
    const d = Float32Array.from(pieno, (v) => (v ? 0 : 1e6));
    const r2 = Math.SQRT2;
    for (let z = 0, i = 0; z < nz; z++)
      for (let x = 0; x < nx; x++, i++) {
        let v = d[i];
        if (!v) continue;
        if (x) v = Math.min(v, d[i - 1] + 1);
        if (z) v = Math.min(v, d[i - nx] + 1, x ? d[i - nx - 1] + r2 : 1e6, x < nx - 1 ? d[i - nx + 1] + r2 : 1e6);
        d[i] = v;
      }
    for (let z = nz - 1, i = d.length - 1; z >= 0; z--)
      for (let x = nx - 1; x >= 0; x--, i--) {
        let v = d[i];
        if (!v) continue;
        if (x < nx - 1) v = Math.min(v, d[i + 1] + 1);
        if (z < nz - 1) v = Math.min(v, d[i + nx] + 1, x < nx - 1 ? d[i + nx + 1] + r2 : 1e6, x ? d[i + nx - 1] + r2 : 1e6);
        d[i] = v;
      }
    return d;
  }

  cella(x: number, z: number): number {
    const [j, k] = [Math.floor(x / this.passo + this.nx / 2), Math.floor(z / this.passo + this.nz / 2)];
    return j < 0 || k < 0 || j >= this.nx || k >= this.nz ? 0 : k * this.nx + j;
  }

  punto(i: number) {
    return { x: ((i % this.nx) + 0.5 - this.nx / 2) * this.passo, z: (Math.floor(i / this.nx) + 0.5 - this.nz / 2) * this.passo };
  }

  vanoIn(x: number, z: number): Vano | undefined {
    return this.vani[this.stanza[this.cella(x, z)] - 1];
  }

  libero(x: number, z: number): boolean {
    return this.libere[this.cella(x, z)] === 1;
  }

  /** Rettangoli che coprono il pavimento di una stanza: [x0, z0, x1, z1] */
  rettangoli(n: number): [number, number, number, number][] {
    const fuori: [number, number, number, number][] = [];
    const aperti = new Map<string, [number, number, number, number]>();
    for (let k = 0; k < this.nz; k++) {
      const riga = new Set<string>();
      for (let j = 0; j < this.nx; j++) {
        if (this.stanza[k * this.nx + j] !== n) continue;
        const da = j;
        while (this.stanza[k * this.nx + j] === n) j++;
        const chiave = `${da},${j}`;
        riga.add(chiave);
        const [x0, x1, z] = [(da - this.nx / 2) * this.passo, (j - this.nx / 2) * this.passo, (k - this.nz / 2) * this.passo];
        const r = aperti.get(chiave);
        if (r) r[3] = z + this.passo;
        else {
          const nuovo: [number, number, number, number] = [x0, z, x1, z + this.passo];
          aperti.set(chiave, nuovo);
          fuori.push(nuovo);
        }
      }
      for (const c of aperti.keys()) if (!riga.has(c)) aperti.delete(c);
    }
    return fuori;
  }

  /** L'oggetto sta dentro una stanza e non entra nei muri */
  ciSta(o: Rettangolo): boolean {
    return !!this.vanoIn(o.x, o.z) && !this.pezzi.some((q) => (q.tipo === 'pieno' || q.tipo === 'finestra') && Math.hypot(q.x - o.x, q.z - o.z) < (q.l + q.p + o.l + o.p) / 2 && siToccano(o, q));
  }

  /** Posizione buona più vicina a quella chiesta; se si trascina contro un muro l'oggetto ci scivola lungo */
  sistema<T extends Rettangolo>(o: T, prima?: Punto): T {
    if (this.ciSta(o)) return o;
    if (prima && this.ciSta({ ...o, x: prima[0], z: prima[1] })) {
      let [x, z] = prima;
      const avanza = (dx: number, dz: number) => {
        let [ok, no] = [0, 1];
        for (let k = 0; k < 9; k++) {
          const t = k ? (ok + no) / 2 : 1;
          if (this.ciSta({ ...o, x: x + dx * t, z: z + dz * t })) ok = t;
          else no = t;
          if (ok === 1) break;
        }
        x += dx * ok;
        z += dz * ok;
      };
      avanza(o.x - x, 0);
      avanza(0, o.z - z);
      return { ...o, x, z };
    }
    for (let r = 0.1; r < 3; r += 0.1)
      for (let k = 0; k < 24; k++) {
        const c = { ...o, x: o.x + r * Math.cos((k * Math.PI) / 12), z: o.z + r * Math.sin((k * Math.PI) / 12) };
        if (this.ciSta(c)) return c;
      }
    // non c'è posto: resta dov'era, o al centro della stanza più grande
    const v = this.vanoIn(o.x, o.z) ?? [...this.vani].sort((a, b) => b.area - a.area)[0];
    return prima ? { ...o, x: prima[0], z: prima[1] } : v ? { ...o, x: v.x, z: v.z } : o;
  }

  private vicina(x: number, z: number, ostacoli?: Uint8Array): number {
    const [j0, k0] = [Math.floor(x / this.passo + this.nx / 2), Math.floor(z / this.passo + this.nz / 2)];
    let [meglio, dist] = [-1, Infinity];
    for (let i = 0; i < this.libere.length; i++) {
      if (!this.libere[i] || ostacoli?.[i]) continue;
      const d = ((i % this.nx) - j0) ** 2 + (Math.floor(i / this.nx) - k0) ** 2;
      if (d < dist) [meglio, dist] = [i, d];
    }
    return meglio;
  }

  /** Posto più vicino dove si può stare in piedi */
  inPiedi(x: number, z: number): Punto {
    const i = this.vicina(x, z);
    if (i < 0) return [x, z];
    if (i === this.cella(x, z)) return [x, z];
    const p = this.punto(i);
    return [p.x, p.z];
  }

  /** Strada a piedi da un punto all'altro passando dalle porte; gira attorno agli oggetti quando si può. Vuota se non c'è */
  percorso(da: Punto, a: Punto, oggetti: Rettangolo[] = []): Punto[] {
    const ostacoli = new Uint8Array(this.stanza.length);
    for (const o of oggetti) {
      const t = (o.r * Math.PI) / 180;
      const [c, s, m] = [Math.cos(t), Math.sin(t), 0.18];
      const giro = Math.hypot(o.l, o.p) / 2 + m;
      this.zona(o.x - giro, o.z - giro, o.x + giro, o.z + giro, (i, x, z) => {
        const [dx, dz] = [x - o.x, z - o.z];
        if (Math.abs(dx * c - dz * s) < o.l / 2 + m && Math.abs(dx * s + dz * c) < o.p / 2 + m) ostacoli[i] = 1;
      });
    }
    return this.cerca(da, a, ostacoli) ?? (oggetti.length ? this.cerca(da, a, new Uint8Array(ostacoli.length)) : undefined) ?? [];
  }

  private cerca(da: Punto, a: Punto, ostacoli: Uint8Array): Punto[] | undefined {
    const [inizio, fine] = [this.vicina(...da, ostacoli), this.vicina(...a, ostacoli)];
    if (inizio < 0 || fine < 0) return undefined;
    const { nx } = this;
    const ok = (i: number) => i >= 0 && i < this.libere.length && this.libere[i] === 1 && !ostacoli[i];
    const padre = new Int32Array(this.libere.length).fill(-1);
    const coda = [fine];
    padre[fine] = fine;
    for (let q = 0; q < coda.length && padre[inizio] < 0; q++) {
      const i = coda[q];
      for (const k of [i - 1, i + 1, i - nx, i + nx]) if (ok(k) && padre[k] < 0) { padre[k] = i; coda.push(k); }
      for (const [k, u, v] of [[i - nx - 1, i - 1, i - nx], [i - nx + 1, i + 1, i - nx], [i + nx - 1, i - 1, i + nx], [i + nx + 1, i + 1, i + nx]])
        if (ok(k) && ok(u) && ok(v) && padre[k] < 0) { padre[k] = i; coda.push(k); }
    }
    if (padre[inizio] < 0) return undefined;
    const celle = [inizio];
    while (celle[celle.length - 1] !== fine) celle.push(padre[celle[celle.length - 1]]);
    // si tolgono i punti di passaggio dove si può andare dritti
    const dritto = (i: number, k: number) => {
      const [p, q] = [this.punto(i), this.punto(k)];
      const n = Math.ceil(Math.hypot(q.x - p.x, q.z - p.z) / (this.passo * 0.7));
      for (let t = 1; t < n; t++) if (!ok(this.cella(p.x + ((q.x - p.x) * t) / n, p.z + ((q.z - p.z) * t) / n))) return false;
      return true;
    };
    const strada: Punto[] = [];
    let qui = 0;
    while (qui < celle.length - 1) {
      let poi = celle.length - 1;
      while (poi > qui + 1 && !dritto(celle[qui], celle[poi])) poi = qui + Math.max(1, Math.floor((poi - qui) * 0.8));
      qui = poi;
      const p = this.punto(celle[qui]);
      strada.push([p.x, p.z]);
    }
    return strada;
  }
}

function nomeProbabile(l: number, p: number, area: number, n: number): string {
  const [corto, largo] = [Math.min(l, p), Math.max(l, p)];
  if (corto <= 2.2 && largo / corto > 2.4) return 'Corridoio';
  if (area < 5) return 'Bagno';
  if (area > 35) return 'Palestra';
  return `Stanza ${n}`;
}

const arro = (v: number) => Math.round(v * 1000) / 1000;

/** La stanza unica trasformata in piano, per poterne aggiungere altre */
export function pianoDaStanza({ l, p, pavimento, finestra }: Stanza): Piano {
  const s = 0.12;
  const [a, b] = [(l + s) / 2, (p + s) / 2];
  const largaF = Math.min(1.8, p * 0.5);
  return {
    l: l + 2 * s, p: p + 2 * s,
    muri: [{ a: [-a, -b], b: [a, -b], s }, { a: [a, -b], b: [a, b], s }, { a: [-a, b], b: [a, b], s }, { a: [-a, -b], b: [-a, b], s }],
    aperture: [
      ...(finestra ? [{ muro: 3, da: b - largaF / 2, l: largaF, tipo: 'finestra' as const }] : []),
      { muro: 2, da: a - 0.45, l: 0.9, tipo: 'porta' },
    ],
    nomi: [{ x: 0, z: 0, nome: 'Sala trattamenti', pavimento }],
  };
}

/** Rimette l'origine al centro; ritorna di quanto si è spostato tutto */
export function ricentra(piano: Piano): { piano: Piano; dx: number; dz: number } {
  if (!piano.muri.length) return { piano, dx: 0, dz: 0 };
  const xs = piano.muri.flatMap((m) => [m.a[0] - m.s / 2, m.a[0] + m.s / 2, m.b[0] - m.s / 2, m.b[0] + m.s / 2]);
  const zs = piano.muri.flatMap((m) => [m.a[1] - m.s / 2, m.a[1] + m.s / 2, m.b[1] - m.s / 2, m.b[1] + m.s / 2]);
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const [dx, dz] = [-(x0 + x1) / 2, -(z0 + z1) / 2];
  const via = ([x, z]: Punto): Punto => [arro(x + dx), arro(z + dz)];
  return {
    piano: { ...piano, l: arro(x1 - x0), p: arro(z1 - z0), muri: piano.muri.map((m) => ({ ...m, a: via(m.a), b: via(m.b) })), nomi: piano.nomi.map((n) => ({ ...n, x: n.x + dx, z: n.z + dz })) },
    dx, dz,
  };
}

/** Nuova stanza (misure interne) attaccata al lato destro, con una porta verso quella accanto */
export function aggiungiStanza(piano: Piano, nome: string, l: number, p: number): { piano: Piano; dx: number; dz: number } {
  const s = 0.12;
  // il muro verticale più a destra e, a parità, il più lungo: la porta sta sul tratto in comune
  const verticali = piano.muri.map((m, i) => ({ m, i })).filter(({ m }) => Math.abs(m.a[0] - m.b[0]) < 0.02);
  const destra = Math.max(...verticali.map(({ m }) => m.a[0]));
  const v = verticali.filter(({ m }) => m.a[0] > destra - 0.05).sort((a, b) => lungo(b.m) - lungo(a.m))[0];
  if (!v) return { piano, dx: 0, dz: 0 };
  const [z0, z1] = [Math.min(v.m.a[1], v.m.b[1]), Math.max(v.m.a[1], v.m.b[1])];
  const x = v.m.a[0];
  const [x2, fondo] = [x + v.m.s / 2 + l + s / 2, z0 + p + s];
  const n = piano.muri.length;
  const comune = Math.min(z1, fondo) - z0;
  const muri: Muro[] = [...piano.muri, { a: [x, z0], b: [x2, z0], s }, { a: [x2, z0], b: [x2, fondo], s }, { a: [x, fondo], b: [x2, fondo], s }];
  // la stanza nuova è più profonda del muro esistente: si chiude il tratto che manca
  if (fondo > z1 + 0.05) muri.push({ a: [x, z1], b: [x, fondo], s });
  const daSopra = v.m.a[1] <= v.m.b[1];
  const da = Math.max(0.1, comune / 2 - 0.45);
  return ricentra({
    ...piano,
    muri,
    aperture: [
      // una finestra lì darebbe sulla stanza nuova
      ...piano.aperture.filter((a) => a.muro !== v.i),
      { muro: v.i, da: daSopra ? da : lungo(v.m) - da - 0.9, l: 0.9, tipo: 'porta' },
      { muro: n + 1, da: (p + s) / 2 - Math.min(1.6, p * 0.5) / 2, l: Math.min(1.6, p * 0.5), tipo: 'finestra' },
    ],
    nomi: [...piano.nomi, { x: (x + x2) / 2, z: (z0 + fondo) / 2, nome }],
  });
}

/** Sposta un muro di lato: quelli che ci finiscono contro si allungano o si accorciano */
export function spostaMuro(piano: Piano, i: number, d: number): Piano {
  const m = piano.muri[i];
  const n = lungo(m) || 1;
  const [ux, uz] = [(m.b[0] - m.a[0]) / n, (m.b[1] - m.a[1]) / n];
  const [nx, nz] = [-uz, ux];
  const sopra = ([x, z]: Punto) => {
    const [dx, dz] = [x - m.a[0], z - m.a[1]];
    const t = dx * ux + dz * uz;
    return Math.abs(dx * nx + dz * nz) < 0.08 && t > -0.12 && t < n + 0.12;
  };
  const via = ([x, z]: Punto): Punto => [arro(x + nx * d), arro(z + nz * d)];
  const aperture = [...piano.aperture];
  const muri = piano.muri.map((q, k) => {
    if (k === i) return { ...q, a: via(q.a), b: via(q.b) };
    const parallelo = Math.abs(((q.b[0] - q.a[0]) * nx + (q.b[1] - q.a[1]) * nz) / (lungo(q) || 1)) < 0.5;
    if (parallelo) return q;
    const nuovo = { ...q, a: sopra(q.a) ? via(q.a) : q.a, b: sopra(q.b) ? via(q.b) : q.b };
    // le porte restano ferme anche se il muro si allunga dall'inizio
    if (nuovo.a !== q.a) {
      const verso = ((q.b[0] - q.a[0]) * nx + (q.b[1] - q.a[1]) * nz) / (lungo(q) || 1);
      aperture.forEach((a, j) => a.muro === k && (aperture[j] = { ...a, da: arro(a.da - d * Math.sign(verso)) }));
    }
    return nuovo;
  });
  return pulisci({ ...piano, muri, aperture });
}

export const togliMuro = (piano: Piano, i: number): Piano => ({
  ...piano,
  muri: piano.muri.filter((_, k) => k !== i),
  aperture: piano.aperture.filter((a) => a.muro !== i).map((a) => (a.muro > i ? { ...a, muro: a.muro - 1 } : a)),
});

/** Porta o finestra centrata nel punto toccato; undefined se il muro è troppo corto o lì c'è già qualcosa */
export function metti(piano: Piano, muro: number, d: number, tipo: Apertura['tipo']): Piano | undefined {
  const n = lungo(piano.muri[muro]);
  const l = Math.min(tipo === 'finestra' ? 1.2 : tipo === 'varco' ? 1.2 : 0.9, n - 0.2);
  if (l < 0.6) return undefined;
  const da = Math.min(Math.max(d - l / 2, 0.1), n - l - 0.1);
  if (piano.aperture.some((a) => a.muro === muro && a.da < da + l && a.da + a.l > da)) return undefined;
  return { ...piano, aperture: [...piano.aperture, { muro, da: arro(da), l: arro(l), tipo }] };
}

/** Via i muri spariti e le aperture rimaste fuori */
export function pulisci(piano: Piano): Piano {
  let p = piano;
  for (let i = p.muri.length - 1; i >= 0; i--) if (lungo(p.muri[i]) < 0.12) p = togliMuro(p, i);
  return {
    ...p,
    aperture: p.aperture.flatMap((a) => {
      const da = Math.max(0, a.da);
      const l = Math.min(lungo(p.muri[a.muro]), a.da + a.l) - da;
      return l < 0.3 ? [] : [{ ...a, da, l }];
    }),
  };
}

/** Tutto più grande o più piccolo: serve quando si corregge la misura vera. Gli spessori restano credibili, le porte larghe com'erano nel disegno */
export function ingrandisci(piano: Piano, k: number): Piano {
  const q = ([x, z]: Punto): Punto => [arro(x * k), arro(z * k)];
  return {
    l: arro(piano.l * k), p: arro(piano.p * k),
    muri: piano.muri.map((m) => ({ a: q(m.a), b: q(m.b), s: arro(Math.min(0.6, Math.max(0.06, m.s * k))) })),
    aperture: piano.aperture.map((a) => ({ ...a, da: arro(a.da * k), l: arro(a.l * k) })),
    nomi: piano.nomi.map((n) => ({ ...n, x: n.x * k, z: n.z * k })),
  };
}

/** Quello salvato sul dispositivo può essere vecchio o rovinato */
export function leggiPiano(d: any): Piano | undefined {
  const num = (v: unknown, max = 60): v is number => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= max;
  const pt = (v: any): v is Punto => Array.isArray(v) && v.length === 2 && v.every((x) => num(x));
  if (!d || !num(d.l) || !num(d.p) || d.l < 1 || d.p < 1 || !Array.isArray(d.muri) || !Array.isArray(d.aperture) || !Array.isArray(d.nomi)) return undefined;
  const muri = d.muri.slice(0, 200);
  if (!muri.length || !muri.every((m: any) => pt(m?.a) && pt(m?.b) && num(m.s, 1) && m.s > 0)) return undefined;
  return {
    l: d.l, p: d.p,
    muri: muri.map(({ a, b, s }: Muro) => ({ a, b, s })),
    aperture: d.aperture
      .filter((a: any) => Number.isInteger(a?.muro) && muri[a.muro] && num(a.da) && num(a.l) && a.l > 0 && ['porta', 'varco', 'finestra'].includes(a.tipo))
      .slice(0, 200).map(({ muro, da, l, tipo }: Apertura) => ({ muro, da, l, tipo })),
    nomi: d.nomi
      .filter((n: any) => num(n?.x) && num(n.z) && typeof n.nome === 'string').slice(0, 60)
      .map(({ x, z, nome, pavimento }: Nome) => ({ x, z, nome: nome.slice(0, 40), ...(['rovere', 'grigio', 'chiaro', 'blu'].includes(pavimento!) && { pavimento }) })),
  };
}
