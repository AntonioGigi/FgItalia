/**
 * "Progetta il tuo studio": misure, sovrapposizioni e prospettiva della foto. Nessuna dipendenza dalla grafica 3D
 * (quella è in studio3d.ts). Lunghezze in metri: x = larghezza, z = profondità, origine al centro della stanza.
 */
import { leggiPiano, Mappa, type Piano } from './piano';

export type Forma =
  | 'lettino' | 'sgabello' | 'scrivania' | 'sedia' | 'armadio' | 'spalliera' | 'specchio' | 'divisorio' | 'lavabo' | 'pianta' | 'palla' | 'tappetino' | 'porta'
  | 'carrello' | 'reformer' | 'halftower' | 'cadillac' | 'chair' | 'barrel' | 'corrector' | 'pannello';

export interface Elemento {
  id: string;
  nome: string;
  forma: Forma;
  l: number;
  p: number;
  h: number;
  /** presente solo per i prodotti del catalogo */
  gruppo?: string;
  /** immagine per riconoscerlo negli elenchi */
  immagine?: string;
  /** c'è il modello 3D in public/modelli/<id>.glb; senza, si usa un disegno generico */
  modello?: boolean;
}

/** Apparecchiature che hanno già il loro carrello: altezza in metri. Le altre poggiano sul carrello generico */
export const SUL_LORO_CARRELLO: Record<string, number> = {
  'back-3-tx': 1.6, 'back-4-tx': 1.6, 'magnetomed-8400': 1, 'pressomed-2900': 1, magrex: 1.45, 'pr999-4-w': 1.9, 'pr999-8-w': 1.9, 'radarmed-2500-cp': 1.8,
};

export const ARREDI: Elemento[] = [
  { id: 'lettino', nome: 'Lettino', forma: 'lettino', l: 0.7, p: 2, h: 0.75 },
  { id: 'sgabello', nome: 'Sgabello', forma: 'sgabello', l: 0.4, p: 0.4, h: 0.52 },
  { id: 'scrivania', nome: 'Scrivania', forma: 'scrivania', l: 1.4, p: 0.7, h: 0.75 },
  { id: 'sedia', nome: 'Sedia', forma: 'sedia', l: 0.5, p: 0.5, h: 0.86 },
  { id: 'armadio', nome: 'Armadio', forma: 'armadio', l: 0.9, p: 0.45, h: 2 },
  { id: 'spalliera', nome: 'Spalliera', forma: 'spalliera', l: 0.9, p: 0.2, h: 2.3 },
  { id: 'specchio', nome: 'Specchio', forma: 'specchio', l: 1, p: 0.05, h: 1.9 },
  { id: 'divisorio', nome: 'Separé', forma: 'divisorio', l: 2, p: 0.1, h: 1.9 },
  { id: 'lavabo', nome: 'Lavabo', forma: 'lavabo', l: 0.6, p: 0.5, h: 0.9 },
  { id: 'tappetino', nome: 'Tappetino', forma: 'tappetino', l: 0.65, p: 1.8, h: 0.02 },
  { id: 'palla', nome: 'Palla', forma: 'palla', l: 0.65, p: 0.65, h: 0.65 },
  { id: 'pianta', nome: 'Pianta', forma: 'pianta', l: 0.5, p: 0.5, h: 1.3 },
  { id: 'porta', nome: 'Porta', forma: 'porta', l: 0.9, p: 0.08, h: 2.1 },
];

/** "2430 × 840 × 390 mm" (lunghezza × profondità × altezza) → metri; undefined se non si capisce */
export function misure(testo: string): { lungo: number; largo: number; alto: number } | undefined {
  const m = testo.match(/([\d.]+)\s*×\s*([\d.]+)\s*×\s*([\d.]+)\s*(mm|cm)/);
  if (!m) return undefined;
  const k = m[4] === 'mm' ? 1000 : 100;
  const [lungo, largo, alto] = [m[1], m[2], m[3]].map((v) => Number(v.replace('.', '')) / k);
  return lungo && largo && alto ? { lungo, largo, alto } : undefined;
}

/** Che disegno usare per un attrezzo Pilates */
export function formaPilates(nome: string, alto: number): Forma {
  if (/half tower/i.test(nome)) return 'halftower';
  if (/spring board|wall tower/i.test(nome)) return 'pannello';
  if (/chair/i.test(nome)) return 'chair';
  if (/barrel/i.test(nome)) return 'barrel';
  if (/corrector/i.test(nome)) return 'corrector';
  return alto > 1.5 ? 'cadillac' : 'reformer';
}

export interface Oggetto {
  n: number;
  id: string;
  x: number;
  z: number;
  /** gradi */
  r: number;
}

export interface Stanza {
  l: number;
  p: number;
  h: number;
  pavimento: 'rovere' | 'grigio' | 'chiaro' | 'blu';
  pareti: 'bianco' | 'sabbia' | 'salvia' | 'azzurro';
  conPareti: boolean;
  finestra: boolean;
  /** più stanze, dalla piantina o aggiunte a mano: se c'è, vale al posto di l × p */
  piano?: Piano;
}

export const STANZA: Stanza = { l: 5, p: 4, h: 2.8, pavimento: 'rovere', pareti: 'bianco', conPareti: true, finestra: true };

const fra = (v: unknown, min: number, max: number, base: number) => {
  const n = Number(v);
  return Number.isFinite(n) && v !== '' && v !== null ? Math.min(max, Math.max(min, n)) : base;
};

export const misuraStanza = {
  l: (v: unknown) => fra(v, 1.5, 30, STANZA.l),
  p: (v: unknown) => fra(v, 1.5, 30, STANZA.p),
  h: (v: unknown) => fra(v, 2, 6, STANZA.h),
};

type Pianta = Pick<Oggetto, 'x' | 'z' | 'r'> & Pick<Elemento, 'l' | 'p'>;

/** I quattro angoli a terra di un oggetto ruotato */
export function angoli({ x, z, r, l, p }: Pianta): [number, number][] {
  const a = (r * Math.PI) / 180;
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return ([[-l / 2, -p / 2], [l / 2, -p / 2], [l / 2, p / 2], [-l / 2, p / 2]] as const).map(([u, v]) => [x + u * c + v * s, z - u * s + v * c]);
}

/** Vero se due oggetti si toccano (teorema degli assi separatori); un centimetro di tolleranza */
export function siToccano(a: Pianta, b: Pianta): boolean {
  const [A, B] = [angoli(a), angoli(b)];
  for (const poligono of [A, B])
    for (let i = 0; i < 2; i++) {
      const [p, q] = [poligono[i], poligono[i + 1]];
      const [nx, nz] = [q[1] - p[1], p[0] - q[0]];
      const n = Math.hypot(nx, nz) || 1;
      const proietta = (punti: [number, number][]) => punti.map(([x, z]) => (x * nx + z * nz) / n);
      const [pa, pb] = [proietta(A), proietta(B)];
      if (Math.max(...pa) <= Math.min(...pb) + 0.01 || Math.max(...pb) <= Math.min(...pa) + 0.01) return false;
    }
  return true;
}

/** Riporta l'oggetto dentro le pareti */
export function dentro<T extends Pianta>(o: T, stanza: Pick<Stanza, 'l' | 'p'>): T {
  const punti = angoli({ ...o, x: 0, z: 0 });
  const mx = Math.max(...punti.map((a) => a[0]));
  const mz = Math.max(...punti.map((a) => a[1]));
  const limita = (v: number, max: number) => Math.min(Math.max(v, -Math.max(0, max)), Math.max(0, max));
  return { ...o, x: limita(o.x, stanza.l / 2 - mx), z: limita(o.z, stanza.p / 2 - mz) };
}

export interface Modello {
  nome: string;
  stanza: Partial<Stanza>;
  oggetti: Omit<Oggetto, 'n'>[];
}

export const MODELLI: Record<string, Modello> = {
  completo: {
    nome: 'Studio con palestra',
    stanza: {
      pavimento: 'rovere', pareti: 'bianco',
      piano: {
        l: 12, p: 8,
        muri: [
          { a: [-5.875, -3.875], b: [5.875, -3.875], s: 0.25 }, { a: [5.875, -3.875], b: [5.875, 3.875], s: 0.25 },
          { a: [-5.875, 3.875], b: [5.875, 3.875], s: 0.25 }, { a: [-5.875, -3.875], b: [-5.875, 3.875], s: 0.25 },
          { a: [1.5, -3.875], b: [1.5, 3.875], s: 0.12 }, { a: [-5.875, -0.3], b: [1.5, -0.3], s: 0.1 }, { a: [-2.2, -3.875], b: [-2.2, -0.3], s: 0.1 },
          { a: [-0.9, 1.6], b: [1.5, 1.6], s: 0.1 }, { a: [-0.9, 1.6], b: [-0.9, 3.875], s: 0.1 },
        ],
        aperture: [
          { muro: 0, da: 1.1, l: 1.4, tipo: 'finestra' }, { muro: 0, da: 4.8, l: 1.4, tipo: 'finestra' }, { muro: 0, da: 8.4, l: 2.4, tipo: 'finestra' },
          { muro: 1, da: 2.4, l: 2.6, tipo: 'finestra' }, { muro: 2, da: 2.6, l: 1.1, tipo: 'porta' }, { muro: 2, da: 5.8, l: 0.8, tipo: 'finestra' },
          { muro: 3, da: 5, l: 1.4, tipo: 'finestra' }, { muro: 4, da: 4, l: 1.2, tipo: 'varco' },
          { muro: 5, da: 1.2, l: 0.9, tipo: 'porta' }, { muro: 5, da: 4.9, l: 0.9, tipo: 'porta' }, { muro: 8, da: 0.5, l: 0.8, tipo: 'porta' },
        ],
        nomi: [
          { x: -4, z: -2, nome: 'Sala 1' }, { x: -0.4, z: -2, nome: 'Sala 2' }, { x: 3.7, z: 0, nome: 'Palestra' }, { x: -3.5, z: 1.8, nome: 'Reception', pavimento: 'chiaro' }, { x: 0.3, z: 2.8, nome: 'Bagno' },
        ],
      },
    },
    oggetti: [
      { id: 'lettino', x: -3.9, z: -2.3, r: 0 }, { id: 'back-4-tx', x: -2.9, z: -2.7, r: 0 }, { id: 'sgabello', x: -2.95, z: -1.7, r: 0 }, { id: 'armadio', x: -5.45, z: -2.6, r: 90 },
      { id: 'lettino', x: -0.3, z: -2.3, r: 0 }, { id: 'physiolaser-12-0-pro', x: 0.8, z: -2.7, r: 0 }, { id: 'electra', x: -1.4, z: -2.7, r: 0 }, { id: 'sgabello', x: 0.7, z: -1.7, r: 0 },
      { id: 'scrivania', x: -4.6, z: 1, r: 90 }, { id: 'sedia', x: -5.2, z: 1, r: 90 }, { id: 'sedia', x: -1.35, z: 2.7, r: 270 }, { id: 'sedia', x: -1.35, z: 3.35, r: 270 }, { id: 'pianta', x: -5.4, z: 3.4, r: 0 },
      { id: 'lavabo', x: 1.15, z: 2.2, r: 270 },
      { id: 'classic-reformer', x: 3, z: 1.9, r: 90 }, { id: 'classic-reformer', x: 4.4, z: 1.9, r: 90 }, { id: 'spalliera', x: 2.4, z: -3.62, r: 0 }, { id: 'specchio', x: 5.7, z: 2.2, r: 270 },
      { id: 'specchio', x: 5.7, z: 3.2, r: 270 }, { id: 'tappetino', x: 2.5, z: -1.9, r: 0 }, { id: 'tappetino', x: 3.4, z: -1.9, r: 0 }, { id: 'palla', x: 5.2, z: -3.2, r: 0 }, { id: 'pianta', x: 1.95, z: 3.4, r: 0 },
    ],
  },
  base: {
    nome: 'Studio singolo',
    stanza: { l: 5, p: 4, pavimento: 'rovere', pareti: 'bianco' },
    oggetti: [
      { id: 'lettino', x: -0.6, z: 0.1, r: 0 },
      { id: 'back-4-tx', x: 0.5, z: -0.6, r: 0 },
      { id: 'sgabello', x: 0.4, z: 0.5, r: 0 },
      { id: 'scrivania', x: 1.7, z: -1.6, r: 0 },
      { id: 'sedia', x: 1.7, z: -0.95, r: 180 },
      { id: 'armadio', x: -2, z: -1.75, r: 0 },
      { id: 'spalliera', x: -2.38, z: 1.45, r: 90 },
      { id: 'pianta', x: 2.2, z: 1.65, r: 0 },
    ],
  },
  due: {
    nome: 'Due postazioni',
    stanza: { l: 6.5, p: 4.2, pavimento: 'grigio', pareti: 'azzurro' },
    oggetti: [
      { id: 'lettino', x: -1.8, z: 0.2, r: 0 },
      { id: 'lettino', x: 1.6, z: 0.2, r: 0 },
      { id: 'divisorio', x: 0, z: -0.9, r: 90 },
      { id: 'back-4-tx', x: -0.7, z: -0.8, r: 0 },
      { id: 'physiolaser-12-0-pro', x: 2.7, z: -0.8, r: 0 },
      { id: 'sgabello', x: -0.9, z: 0.6, r: 0 },
      { id: 'sgabello', x: 2.5, z: 0.6, r: 0 },
      { id: 'lavabo', x: -2.9, z: -1.8, r: 0 },
      { id: 'armadio', x: -1.9, z: -1.85, r: 0 },
    ],
  },
  pilates: {
    nome: 'Sala Pilates',
    stanza: { l: 8, p: 5.5, pavimento: 'chiaro', pareti: 'salvia' },
    oggetti: [
      { id: 'classic-reformer', x: -2.9, z: 0.4, r: 90 },
      { id: 'classic-reformer', x: -1.4, z: 0.4, r: 90 },
      { id: 'classic-reformer', x: 0.1, z: 0.4, r: 90 },
      { id: 'emw-cadillac-bed', x: 2, z: 0.2, r: 90 },
      { id: 'emi-iron-pilates-chair', x: 3.4, z: -0.8, r: 0 },
      { id: 'emi-pilates-ladder-barrel', x: 3.2, z: 1.2, r: 0 },
      { id: 'specchio', x: -2.6, z: -2.7, r: 0 },
      { id: 'specchio', x: -1.55, z: -2.7, r: 0 },
      { id: 'specchio', x: -0.5, z: -2.7, r: 0 },
      { id: 'pianta', x: 3.6, z: -2.35, r: 0 },
    ],
  },
};

/** Elenco per il preventivo: "2 × Lettino" */
export function riepilogo(oggetti: Pick<Oggetto, 'id'>[], elementi: Map<string, Elemento>) {
  const quanti = new Map<string, number>();
  for (const o of oggetti) if (elementi.has(o.id)) quanti.set(o.id, (quanti.get(o.id) ?? 0) + 1);
  const voci = [...quanti].map(([id, n]) => ({ elemento: elementi.get(id)!, n }));
  return { prodotti: voci.filter((v) => v.elemento.gruppo), arredi: voci.filter((v) => !v.elemento.gruppo) };
}

export function testoRichiesta(stanza: Stanza, oggetti: Pick<Oggetto, 'id'>[], elementi: Map<string, Elemento>): string {
  const { prodotti, arredi } = riepilogo(oggetti, elementi);
  const righe = (voci: typeof prodotti) => voci.map((v) => `- ${v.n} × ${v.elemento.nome}`).join('\n');
  const n = (v: number) => v.toLocaleString('it-IT', { maximumFractionDigits: 2 });
  return [
    `Buongiorno, ho progettato il mio studio sul vostro sito e vorrei un preventivo.\n${stanza.piano ? `Lo studio è di ${n(stanza.piano.l)} × ${n(stanza.piano.p)} m:\n${new Mappa(stanza.piano).vani.map((v) => `- ${v.nome}: circa ${n(Math.round(v.area))} m²`).join('\n')}` : `Stanza: ${n(stanza.l)} × ${n(stanza.p)} m.`}`,
    prodotti.length && `Dal catalogo:\n${righe(prodotti)}`,
    arredi.length && `Arredi (indicativi):\n${righe(arredi)}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

/** Quello che era salvato sul dispositivo, ripulito: può venire da una versione vecchia o essere rovinato */
export function leggiProgetto(testo: string | null, elementi: Map<string, Elemento>): { stanza: Stanza; oggetti: Omit<Oggetto, 'n'>[] } | undefined {
  try {
    const d = JSON.parse(testo ?? '');
    const s = d.stanza ?? {};
    const uno = <T extends string>(v: unknown, tra: readonly T[]): T => (tra.includes(v as T) ? (v as T) : tra[0]);
    const piano = leggiPiano(s.piano);
    return {
      stanza: {
        ...(piano && { piano }),
        l: misuraStanza.l(s.l),
        p: misuraStanza.p(s.p),
        h: misuraStanza.h(s.h),
        pavimento: uno(s.pavimento, ['rovere', 'grigio', 'chiaro', 'blu']),
        pareti: uno(s.pareti, ['bianco', 'sabbia', 'salvia', 'azzurro']),
        conPareti: s.conPareti !== false,
        finestra: s.finestra !== false,
      },
      oggetti: (Array.isArray(d.oggetti) ? d.oggetti : [])
        .filter((o: Oggetto) => elementi.has(o?.id) && [o.x, o.z, o.r].every(Number.isFinite))
        .slice(0, 80)
        .map(({ id, x, z, r }: Oggetto) => ({ id, x, z, r })),
    };
  } catch {
    return undefined;
  }
}

export interface Vista {
  /** distanza focale in pixel della foto */
  f: number;
  posizione: [number, number, number];
  /** assi della macchina fotografica nel mondo: destra, alto, indietro */
  assi: [Vettore, Vettore, Vettore];
}
type Vettore = [number, number, number];

const scala = (v: Vettore, k: number): Vettore => [v[0] * k, v[1] * k, v[2] * k];
const punto = (a: Vettore, b: Vettore) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const croce = (a: Vettore, b: Vettore): Vettore => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unita = (v: Vettore) => scala(v, 1 / Math.hypot(...v));

/** Sistema lineare con eliminazione di Gauss; undefined se i punti sono allineati */
export function risolvi(m: number[][]): number[] | undefined {
  const n = m.length;
  for (let i = 0; i < n; i++) {
    let perno = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[perno][i])) perno = r;
    if (Math.abs(m[perno][i]) < 1e-9) return undefined;
    [m[i], m[perno]] = [m[perno], m[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const k = m[r][i] / m[i][i];
      for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c];
    }
  }
  return m.map((riga, i) => riga[n] / riga[i]);
}

/**
 * Da dove è stata scattata la foto. Servono quattro punti del pavimento che formano un rettangolo di misure note:
 * davanti a sinistra, davanti a destra, in fondo a destra, in fondo a sinistra (pixel, origine in alto a sinistra).
 */
export function vistaDaFoto(punti: [number, number][], rettangolo: { l: number; p: number }, foto: { l: number; h: number }): Vista | undefined {
  const lato = Math.max(foto.l, foto.h);
  const { l, p } = rettangolo;
  const mondo = [[-l / 2, p / 2], [l / 2, p / 2], [l / 2, -p / 2], [-l / 2, -p / 2]];
  // immagine centrata, y verso l'alto, in unità del lato lungo: numeri vicini a 1 e conti stabili
  const img = punti.map(([u, v]) => [(u - foto.l / 2) / lato, (foto.h / 2 - v) / lato]);
  // omografia pavimento → foto, con l'ultimo coefficiente fissato a 1
  const h = risolvi(
    mondo.flatMap(([x, z], i) => {
      const [u, v] = img[i];
      return [
        [x, z, 1, 0, 0, 0, -u * x, -u * z, u],
        [0, 0, 0, x, z, 1, -v * x, -v * z, v],
      ];
    }),
  );
  if (!h) return undefined;
  const h1: Vettore = [h[0], h[3], h[6]];
  const h2: Vettore = [h[1], h[4], h[7]];
  const h3: Vettore = [h[2], h[5], 1];
  // i due lati del rettangolo sono perpendicolari e nella stessa scala: da qui la focale (w = 1/f²)
  const [a1, b1] = [h1[0] * h2[0] + h1[1] * h2[1], h1[2] * h2[2]];
  const [a2, b2] = [h1[0] ** 2 + h1[1] ** 2 - h2[0] ** 2 - h2[1] ** 2, h1[2] ** 2 - h2[2] ** 2];
  const w = -(a1 * b1 + a2 * b2) / (a1 ** 2 + a2 ** 2);
  let f = w > 0 ? 1 / Math.sqrt(w) : 0;
  // fuori dagli obiettivi normali: i punti sono imprecisi, si usa quello di un telefono comune
  if (!(f > 0.35 && f < 4)) f = 0.75;
  const k = (v: Vettore): Vettore => [v[0] / f, v[1] / f, -v[2]];
  const [q1, q2, q3] = [k(h1), k(h2), k(h3)];
  const s = 2 / (Math.hypot(...q1) + Math.hypot(...q2));
  const rx = unita(q1);
  const ry = unita(croce(unita(q2), rx));
  const rz = croce(rx, ry);
  const t = scala(q3, s);
  // posizione = -Rᵀ t
  const posizione: Vettore = [-punto(rx, t), -punto(ry, t), -punto(rz, t)];
  // sotto il pavimento o dietro la scena: i punti sono stati messi nell'ordine sbagliato
  if (!posizione.every(Number.isFinite) || posizione[1] < 0.2) return undefined;
  const assi = [0, 1, 2].map((i) => [rx[i], ry[i], rz[i]] as Vettore) as Vista['assi'];
  const davanti = mondo.every(([x, z]) => punto(assi[2], [x - posizione[0], -posizione[1], z - posizione[2]]) < 0);
  return davanti ? { f: f * lato, posizione, assi } : undefined;
}
