/** Disegno in pianta: minimappa e correzione di muri, porte e finestre */
import { giroMuro, lungo, lungoMuro, Mappa, metti, pezzi, pulisci, ricentra, spostaMuro, togliMuro, type Piano, type Punto } from './piano';

const NS = 'http://www.w3.org/2000/svg';
type Attr = Record<string, string | number>;
const nodo = (nome: string, attr: Attr = {}, testo = '') => {
  const n = document.createElementNS(NS, nome);
  for (const [k, v] of Object.entries(attr)) n.setAttribute(k, String(v));
  if (testo) n.textContent = testo;
  return n;
};
const numero = (v: number, d = 1) => v.toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });

/** Stanze, muri e aperture in metri dentro un <svg> */
export function disegna(svg: SVGSVGElement, piano: Piano, mappa: Mappa, dettagli: boolean, prima: SVGElement[] = []) {
  const m = dettagli ? 0.5 : 0.15;
  svg.setAttribute('viewBox', `${-piano.l / 2 - m} ${-piano.p / 2 - m} ${piano.l + 2 * m} ${piano.p + 2 * m}`);
  const parti: SVGElement[] = [...prima];
  for (const v of mappa.vani)
    parti.push(nodo('path', { class: 'vano', 'data-vano': v.n, d: mappa.rettangoli(v.n).map(([a, b, c, d]) => `M${a - 0.03} ${b - 0.03}H${c + 0.03}V${d + 0.03}H${a - 0.03}Z`).join('') }));
  for (const q of pezzi(piano))
    parti.push(nodo('rect', { class: q.tipo, x: -q.l / 2, y: -q.p / 2, width: q.l, height: q.p, transform: `translate(${q.x} ${q.z}) rotate(${-q.r})` }));
  if (dettagli)
    for (const v of mappa.vani) {
      const k = Math.min(0.34, v.l / (v.nome.length * 0.62 + 1), piano.l / 22);
      parti.push(nodo('text', { x: v.x, y: v.z, 'font-size': k }, v.nome), nodo('text', { class: 'misura', x: v.x, y: v.z + k * 1.15, 'font-size': k * 0.78 }, `${numero(v.l)} × ${numero(v.p)} m`));
    }
  svg.replaceChildren(...parti);
}

export type Attrezzo = 'sposta' | 'muro' | 'porta' | 'finestra' | 'togli';
interface Sfondo { url: string; x: number; z: number; l: number; p: number }

export class EditorPianta {
  attrezzo: Attrezzo = 'sposta';
  sfondo: Sfondo | null = null;
  private piano!: Piano;

  constructor(
    private svg: SVGSVGElement,
    private avvisa: { prima: () => void; cambiato: (p: Piano, dx: number, dz: number) => void; stanza: (n: number) => void; messaggio: (t: string) => void },
  ) {
    let presa: { muro: number; da: Punto; orig: Piano; apertura?: number; mosso?: boolean; linea?: Punto } | null = null;
    svg.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary || e.button) return;
      e.preventDefault();
      const p = this.dove(e);
      if (this.attrezzo === 'muro') {
        const linea = this.aggancia(p);
        presa = { muro: -1, da: linea, orig: this.piano, linea };
        return svg.setPointerCapture(e.pointerId);
      }
      const { muro, d } = this.vicino(p);
      if (muro < 0) {
        const vano = (e.target as Element).getAttribute('data-vano');
        if (vano && this.attrezzo === 'sposta') this.avvisa.stanza(Number(vano));
        else if (this.attrezzo !== 'sposta') this.avvisa.messaggio('Tocca un muro.');
        return;
      }
      const apertura = this.piano.aperture.findIndex((a) => a.muro === muro && d > a.da - 0.05 && d < a.da + a.l + 0.05);
      if (this.attrezzo === 'togli') {
        this.avvisa.prima();
        return this.fatto(apertura >= 0 ? { ...this.piano, aperture: this.piano.aperture.filter((_, i) => i !== apertura) } : togliMuro(this.piano, muro));
      }
      if (this.attrezzo !== 'sposta') {
        const base = apertura >= 0 ? { ...this.piano, aperture: this.piano.aperture.filter((_, i) => i !== apertura) } : this.piano;
        const nuovo = metti(base, muro, d, this.attrezzo);
        if (!nuovo) return this.avvisa.messaggio('Qui non c’è spazio.');
        this.avvisa.prima();
        return this.fatto(nuovo);
      }
      presa = { muro, da: p, orig: this.piano, ...(apertura >= 0 && { apertura }) };
      svg.setPointerCapture(e.pointerId);
    });
    svg.addEventListener('pointermove', (e) => {
      if (!presa) return;
      const p = this.dove(e);
      const [dx, dz] = [p[0] - presa.da[0], p[1] - presa.da[1]];
      if (!presa.mosso && Math.hypot(dx, dz) < 0.04) return;
      if (!presa.mosso && !presa.linea) this.avvisa.prima();
      presa.mosso = true;
      if (presa.linea) {
        const fine = this.aggancia(this.dritto(presa.linea, p), presa.linea);
        presa.da = presa.linea;
        this.mostra(presa.orig, nodo('line', { class: 'nuovo', x1: presa.linea[0], y1: presa.linea[1], x2: fine[0], y2: fine[1] }), nodo('text', { class: 'misura', x: (presa.linea[0] + fine[0]) / 2, y: (presa.linea[1] + fine[1]) / 2 - 0.2, 'font-size': 0.3 }, `${numero(Math.hypot(fine[0] - presa.linea[0], fine[1] - presa.linea[1]), 2)} m`));
        return;
      }
      const m = presa.orig.muri[presa.muro];
      const n = lungo(m) || 1;
      const [ux, uz] = [(m.b[0] - m.a[0]) / n, (m.b[1] - m.a[1]) / n];
      if (presa.apertura !== undefined) {
        const a = presa.orig.aperture[presa.apertura];
        const da = Math.min(Math.max(0.05, a.da + dx * ux + dz * uz), n - a.l - 0.05);
        const libera = !presa.orig.aperture.some((b, i) => i !== presa!.apertura && b.muro === a.muro && b.da < da + a.l && b.da + b.l > da);
        if (libera) this.piano = { ...presa.orig, aperture: presa.orig.aperture.map((b, i) => (i === presa!.apertura ? { ...b, da } : b)) };
      } else this.piano = spostaMuro(presa.orig, presa.muro, Math.round((-dx * uz + dz * ux) * 20) / 20);
      this.mostra(this.piano);
    });
    const fine = (e: PointerEvent) => {
      if (!presa) return;
      const { linea, mosso, orig } = presa;
      presa = null;
      if (!mosso) return this.mostra(this.piano);
      if (!linea) return this.fatto(this.piano);
      const b = this.aggancia(this.dritto(linea, this.dove(e)), linea);
      if (Math.hypot(b[0] - linea[0], b[1] - linea[1]) < 0.3) return this.mostra(orig);
      this.avvisa.prima();
      this.fatto({ ...orig, muri: [...orig.muri, { a: linea, b, s: 0.1 }] });
    };
    svg.addEventListener('pointerup', fine);
    svg.addEventListener('pointercancel', () => {
      if (presa) this.piano = presa.orig;
      presa = null;
      this.mostra(this.piano);
    });
  }

  apri(piano: Piano) {
    this.piano = piano;
    this.mostra(piano);
  }

  private fatto(p: Piano) {
    const { piano, dx, dz } = ricentra(pulisci(p));
    this.piano = piano;
    if (this.sfondo) this.sfondo = { ...this.sfondo, x: this.sfondo.x + dx, z: this.sfondo.z + dz };
    this.avvisa.cambiato(piano, dx, dz);
    this.mostra(piano);
  }

  private mostra(piano: Piano, ...sopra: SVGElement[]) {
    const s = this.sfondo;
    // il riquadro resta fermo finché si trascina: il piano ha ancora le sue misure di partenza
    disegna(this.svg, piano, new Mappa(piano), true, s ? [nodo('image', { href: s.url, x: s.x - s.l / 2, y: s.z - s.p / 2, width: s.l, height: s.p, preserveAspectRatio: 'none', opacity: 0.35 })] : []);
    this.svg.append(...sopra);
  }

  private dove(e: PointerEvent): Punto {
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(this.svg.getScreenCTM()!.inverse());
    return [p.x, p.y];
  }

  /** Metri che corrispondono a un dito sullo schermo */
  private get dito() {
    return 15 / (this.svg.getScreenCTM()?.a || 50);
  }

  private vicino([x, z]: Punto) {
    let [muro, d, dist] = [-1, 0, Infinity];
    this.piano.muri.forEach((m, i) => {
      const n = lungo(m) || 1;
      const t = Math.min(n, Math.max(0, ((x - m.a[0]) * (m.b[0] - m.a[0]) + (z - m.a[1]) * (m.b[1] - m.a[1])) / n));
      const [px, pz] = lungoMuro(m, t);
      const v = Math.hypot(x - px, z - pz) - m.s / 2;
      if (v < dist) [muro, d, dist] = [i, t, v];
    });
    return dist <= this.dito ? { muro, d } : { muro: -1, d: 0 };
  }

  /** Orizzontale o verticale */
  private dritto(a: Punto, b: Punto): Punto {
    return Math.abs(b[0] - a[0]) > Math.abs(b[1] - a[1]) ? [b[0], a[1]] : [a[0], b[1]];
  }

  /** Attacca il punto all'asse del muro vicino, muovendosi solo lungo la linea che si sta tirando */
  private aggancia(p: Punto, da?: Punto): Punto {
    let [meglio, dist] = [p, Math.max(0.3, this.dito)];
    for (const m of this.piano.muri) {
      const orizz = Math.abs(giroMuro(m)) < 1 || Math.abs(giroMuro(m)) > 179;
      const vert = Math.abs(Math.abs(giroMuro(m)) - 90) < 1;
      if (!orizz && !vert) continue;
      const k = orizz ? 1 : 0;
      if (da && Math.abs(da[k] - p[k]) < 0.01) continue;
      const [min, max] = [Math.min(m.a[1 - k], m.b[1 - k]) - 0.2, Math.max(m.a[1 - k], m.b[1 - k]) + 0.2];
      const d = Math.abs(m.a[k] - p[k]);
      if (d < dist && p[1 - k] > min && p[1 - k] < max) {
        dist = d;
        meglio = k ? [p[0], m.a[1]] : [m.a[0], p[1]];
      }
    }
    return meglio.map((v) => Math.round(v * 100) / 100) as Punto;
  }
}
