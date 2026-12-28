/** Grafica 3D di "Progetta il tuo studio": modelli semplici in misura reale, stanza, viste. I conti sono in studio.ts */
import {
  AmbientLight, BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight,
  LineBasicMaterial, LineLoop, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PCFShadowMap, PerspectiveCamera, Plane, PlaneGeometry, Raycaster, RepeatWrapping,
  Scene, ShadowMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TextureLoader, Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dentro, siToccano, SUL_LORO_CARRELLO, type Elemento, type Oggetto, type Stanza, type Vista } from './studio';

const mat = (color: string, roughness = 0.7, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const M = {
  blu: mat('#24466f', 0.55),
  notte: mat('#0f2138', 0.5),
  oro: mat('#e0a030', 0.5),
  bianco: mat('#f4f6f8', 0.45),
  grigio: mat('#c3ccd4', 0.45, 0.25),
  metallo: mat('#a9b3bc', 0.3, 0.6),
  scuro: mat('#2b333c', 0.6),
  legno: mat('#c79a63', 0.65),
  verde: mat('#4f7f56', 0.8),
  terra: mat('#b9795a', 0.8),
  vetro: new MeshStandardMaterial({ color: '#d7e6ee', roughness: 0.08, metalness: 0.75 }),
  telo: new MeshStandardMaterial({ color: '#dfe8ee', roughness: 0.9, side: DoubleSide }),
};
type Mat = MeshStandardMaterial;

/** Scatola con la base alla quota y */
function scatola(g: Group, m: Mat, l: number, h: number, p: number, x = 0, y = 0, z = 0, tondo = 0) {
  const r = Math.min(tondo, l / 2.01, h / 2.01, p / 2.01);
  const o = new Mesh(r > 0 ? new RoundedBoxGeometry(l, h, p, 3, r) : new BoxGeometry(l, h, p), m);
  o.position.set(x, y + h / 2, z);
  g.add(o);
  return o;
}
function tubo(g: Group, m: Mat, r: number, h: number, x = 0, y = 0, z = 0, r2 = r) {
  const o = new Mesh(new CylinderGeometry(r2, r, h, 20), m);
  o.position.set(x, y + h / 2, z);
  g.add(o);
  return o;
}
const gambe = (g: Group, m: Mat, l: number, p: number, h: number, s = 0.04) => {
  for (const x of [-1, 1]) for (const z of [-1, 1]) scatola(g, m, s, h, s, (x * (l - s)) / 2, 0, (z * (p - s)) / 2);
};

/** Reformer: telaio per il lungo su x, carrello, poggiatesta, barra piedi e molle */
function reformer(g: Group, l: number, p: number, h: number, legno: boolean) {
  const telaio = legno ? M.legno : M.bianco;
  const piano = Math.min(h, 0.4);
  const base = piano * 0.55;
  for (const z of [-1, 1]) scatola(g, telaio, l, piano * 0.32, 0.07, 0, base, (z * (p - 0.07)) / 2, 0.02);
  for (const x of [-1, 1]) scatola(g, telaio, 0.09, piano * 0.32, p, (x * (l - 0.09)) / 2, base, 0, 0.02);
  gambe(g, legno ? M.legno : M.grigio, l * 0.94, p, base, 0.07);
  scatola(g, M.blu, l * 0.4, 0.07, p * 0.72, l * 0.08, piano * 0.87, 0, 0.025);
  scatola(g, M.blu, 0.26, 0.09, p * 0.4, l * 0.08 + l * 0.2 + 0.16, piano * 0.87, 0, 0.03);
  for (const z of [-0.18, -0.06, 0.06, 0.18]) {
    const molla = tubo(g, M.metallo, 0.012, l * 0.22, -l * 0.23, 0, z * p * 1.6);
    molla.rotation.z = Math.PI / 2;
    molla.position.y = base + 0.05;
  }
  const alta = Math.max(piano + 0.28, h > 0.5 && h < 1.2 ? h : 0);
  for (const z of [-1, 1]) tubo(g, M.metallo, 0.018, alta - base, -l * 0.36, base, (z * (p - 0.1)) / 2);
  const barra = tubo(g, M.scuro, 0.026, p - 0.08, -l * 0.36);
  barra.rotation.x = Math.PI / 2;
  barra.position.y = alta;
}

function torre(g: Group, p: number, h: number, da: number, a: number) {
  for (const x of [da, a]) for (const z of [-1, 1]) tubo(g, M.metallo, 0.02, h, x, 0, (z * (p - 0.06)) / 2);
  for (const z of [-1, 1]) {
    const o = tubo(g, M.metallo, 0.02, Math.abs(a - da), (a + da) / 2, 0, (z * (p - 0.06)) / 2);
    o.rotation.z = Math.PI / 2;
    o.position.y = h - 0.02;
  }
  for (const [x, y] of [[da, h - 0.02], [a, h - 0.02], [a, h * 0.62]]) {
    const o = tubo(g, M.metallo, 0.02, p - 0.06, x);
    o.rotation.x = Math.PI / 2;
    o.position.y = y;
  }
}

const PIANO = 0.895;
function carrello(g: Group, l: number, p: number) {
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const ruota = new Mesh(new SphereGeometry(0.04, 14, 10), M.scuro);
    ruota.position.set(x * l * 0.42, 0.04, z * p * 0.42);
    g.add(ruota);
  }
  scatola(g, M.grigio, l, 0.05, p, 0, 0.07, 0, 0.02);
  scatola(g, M.bianco, l * 0.72, 0.5, p * 0.72, 0, 0.12, 0, 0.03);
  for (const y of [0.18, 0.34]) scatola(g, M.grigio, l * 0.6, 0.12, 0.015, 0, y + 0.02, p * 0.365, 0.005);
  scatola(g, M.grigio, 0.09, 0.28, 0.07, 0, 0.6, -p * 0.2);
  scatola(g, M.bianco, l, 0.035, p * 0.9, 0, 0.86, 0, 0.015);
}

/** Foto del prodotto in piedi nella stanza: gira da sola verso chi guarda, così si riconosce da ogni lato */
interface Figura {
  perno: Group;
  foglio: Mesh;
  base: number;
  l: number;
  h: number;
}
const trame = new Map<string, Promise<Texture>>();
function trama(file: string): Promise<Texture> {
  let t = trame.get(file);
  if (!t) {
    t = new TextureLoader().loadAsync(file).then((x) => {
      x.colorSpace = SRGBColorSpace;
      x.anisotropy = 8;
      return x;
    });
    trame.set(file, t);
  }
  return t;
}

function figura(g: Group, e: Elemento, pronta: () => void): boolean {
  if (!e.figura) return false;
  const { file, scontornata } = e.figura;
  const propria = scontornata ? SUL_LORO_CARRELLO[e.id] : undefined;
  if (!propria) carrello(g, e.l, e.p);
  const perno = new Group();
  // prima si gira verso chi guarda, poi si inclina
  perno.rotation.order = 'YXZ';
  g.add(perno);
  trama(file).then(
    (map) => {
      const { width, height } = map.image as HTMLImageElement;
      const forma = width / height;
      // sul carrello generico le misure sono un po' generose, altrimenti i dispositivi tascabili non si riconoscono
      const h = propria ?? Math.min(0.36, 0.52 / forma);
      const foglio = new Mesh(new PlaneGeometry(h * forma, h), new MeshBasicMaterial({ map, side: DoubleSide, transparent: scontornata, alphaTest: scontornata ? 0.35 : 0 }));
      foglio.castShadow = true;
      if (!scontornata) {
        const bordo = new Mesh(new PlaneGeometry(h * forma + 0.03, h + 0.03), new MeshBasicMaterial({ color: '#ffffff', side: DoubleSide }));
        bordo.position.z = -0.004;
        foglio.add(bordo);
      }
      perno.add(foglio);
      g.userData.figura = { perno, foglio, base: propria ? 0 : PIANO, l: h * forma, h } satisfies Figura;
      pronta();
    },
    () => {
      // foto non raggiungibile: resta il disegno generico
      if (propria) carrello(g, e.l, e.p);
      pronta();
    },
  );
  return true;
}

/** Nome del prodotto sospeso sopra il modello */
function targhetta(nome: string): Sprite {
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  const font = '700 34px "Plus Jakarta Sans", system-ui, sans-serif';
  x.font = font;
  c.width = Math.ceil(x.measureText(nome).width) + 44;
  c.height = 60;
  x.font = font;
  x.fillStyle = '#0f2138';
  x.beginPath();
  x.roundRect(0, 0, c.width, c.height, 30);
  x.fill();
  x.fillStyle = '#ffffff';
  x.textBaseline = 'middle';
  x.fillText(nome, 22, 32);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  const s = new Sprite(new SpriteMaterial({ map, depthTest: false, sizeAttenuation: false }));
  s.renderOrder = 10;
  s.center.set(0.5, 0);
  s.userData.forma = c.width / c.height;
  return s;
}

const disegni: Record<Elemento['forma'], (g: Group, l: number, p: number, h: number, nome: string) => void> = {
  lettino(g, l, p, h) {
    scatola(g, M.bianco, l * 0.72, 0.07, p * 0.62, 0, 0.04, 0, 0.02);
    for (const z of [-0.2, 0.2]) scatola(g, M.grigio, 0.12, h - 0.24, 0.12, 0, 0.1, z * p);
    scatola(g, M.bianco, l * 0.86, 0.05, p * 0.94, 0, h - 0.15, 0, 0.02);
    scatola(g, M.blu, l, 0.1, p * 0.66, 0, h - 0.1, p * 0.17, 0.035);
    scatola(g, M.blu, l, 0.1, p * 0.32, 0, h - 0.1, -p * 0.34, 0.035);
    scatola(g, M.notte, 0.13, 0.012, 0.2, 0, h, -p * 0.39, 0.005);
    scatola(g, M.telo, l * 0.62, 0.006, p * 0.64, 0, h, p * 0.17);
  },
  sgabello(g, l, _p, h) {
    tubo(g, M.blu, l * 0.45, 0.08, 0, h - 0.08);
    tubo(g, M.metallo, 0.025, h - 0.12, 0, 0.06);
    for (let i = 0; i < 5; i++) {
      const a = (i * Math.PI * 2) / 5;
      const b = scatola(g, M.scuro, l * 0.45, 0.03, 0.04, Math.cos(a) * l * 0.22, 0.05, Math.sin(a) * l * 0.22);
      b.rotation.y = -a;
      const ruota = new Mesh(new SphereGeometry(0.028, 12, 8), M.scuro);
      ruota.position.set(Math.cos(a) * l * 0.44, 0.028, Math.sin(a) * l * 0.44);
      g.add(ruota);
    }
  },
  scrivania(g, l, p, h) {
    scatola(g, M.legno, l, 0.035, p, 0, h - 0.035, 0, 0.01);
    gambe(g, M.bianco, l, p, h - 0.035, 0.05);
    scatola(g, M.bianco, 0.4, h - 0.12, p * 0.85, l / 2 - 0.25, 0.06, 0, 0.01);
    scatola(g, M.scuro, 0.5, 0.31, 0.02, -0.1, h + 0.1, -p * 0.22, 0.008);
    scatola(g, M.grigio, 0.05, 0.12, 0.04, -0.1, h, -p * 0.24);
    scatola(g, M.grigio, 0.4, 0.015, 0.13, -0.1, h, p * 0.08, 0.005);
  },
  sedia(g, l, p, h) {
    scatola(g, M.blu, l * 0.94, 0.07, p * 0.9, 0, 0.42, 0, 0.03);
    scatola(g, M.blu, l * 0.9, h - 0.5, 0.05, 0, 0.5, -p / 2 + 0.04, 0.02);
    gambe(g, M.metallo, l * 0.9, p * 0.9, 0.43, 0.025);
  },
  armadio(g, l, p, h) {
    scatola(g, M.bianco, l, h, p, 0, 0, 0, 0.008);
    for (const x of [-1, 1]) {
      scatola(g, M.bianco, l / 2 - 0.012, h - 0.1, 0.012, (x * l) / 4, 0.07, p / 2);
      scatola(g, M.oro, 0.012, 0.2, 0.02, x * 0.035, h * 0.47, p / 2 + 0.01);
    }
  },
  spalliera(g, l, p, h) {
    for (const x of [-1, 0, 1]) scatola(g, M.legno, 0.035, h, p * 0.6, (x * (l - 0.035)) / 2, 0, -p * 0.15);
    for (let y = 0.15; y < h; y += 0.155) {
      const o = tubo(g, M.legno, 0.018, l, 0, 0, p * 0.12);
      o.rotation.z = Math.PI / 2;
      o.position.y = y;
    }
  },
  specchio(g, l, p, h) {
    scatola(g, M.grigio, l, h, p * 0.5, 0, 0, -p * 0.2);
    scatola(g, M.vetro, l - 0.03, h - 0.03, 0.01, 0, 0.015, p * 0.12);
  },
  divisorio(g, l, _p, h) {
    for (const x of [-1, 0, 1]) tubo(g, M.metallo, 0.015, h, (x * (l - 0.03)) / 2);
    for (const x of [-1, 1]) scatola(g, M.telo, l / 2 - 0.05, h - 0.25, 0.012, (x * l) / 4, 0.2);
    for (const x of [-1, 0, 1]) scatola(g, M.scuro, 0.05, 0.025, 0.4, (x * (l - 0.05)) / 2);
  },
  lavabo(g, l, p, h) {
    scatola(g, M.legno, l, h - 0.28, p, 0, 0.1, 0, 0.01);
    scatola(g, M.bianco, l, 0.16, p, 0, h - 0.18, 0, 0.03);
    scatola(g, M.grigio, l * 0.7, 0.012, p * 0.55, 0, h - 0.03, 0.03, 0.005);
    tubo(g, M.metallo, 0.014, 0.2, 0, h - 0.02, -p * 0.36);
    scatola(g, M.metallo, 0.025, 0.02, 0.16, 0, h + 0.17, -p * 0.22);
  },
  pianta(g, l, _p, h) {
    tubo(g, M.terra, l * 0.24, h * 0.26, 0, 0, 0, l * 0.32);
    tubo(g, M.legno, 0.015, h * 0.35, 0, h * 0.25);
    for (let i = 0; i < 16; i++) {
      const foglia = new Mesh(new SphereGeometry(0.11, 10, 8), M.verde);
      const a = i * 2.4;
      const r = l * (0.12 + 0.18 * ((i * 7) % 5) / 5);
      foglia.scale.set(0.8, 1.9, 0.35);
      foglia.position.set(Math.cos(a) * r, h * (0.52 + (0.34 * i) / 16), Math.sin(a) * r);
      foglia.rotation.set(Math.sin(a) * 0.6, -a, Math.cos(a) * -0.6);
      g.add(foglia);
    }
  },
  palla(g, l) {
    const o = new Mesh(new SphereGeometry(l / 2, 32, 24), M.oro);
    o.position.y = l / 2;
    g.add(o);
  },
  tappetino(g, l, p, h) {
    scatola(g, M.blu, l, h, p, 0, 0, 0, 0.008);
  },
  porta(g, l, p, h) {
    scatola(g, M.legno, l - 0.1, h - 0.05, p * 0.6);
    for (const x of [-1, 1]) scatola(g, M.bianco, 0.05, h, p, (x * (l - 0.05)) / 2);
    scatola(g, M.bianco, l, 0.05, p, 0, h - 0.05);
    scatola(g, M.metallo, 0.12, 0.02, p + 0.06, l * 0.34, h * 0.48);
  },
  // apparecchiatura senza foto: un carrello con un dispositivo generico
  carrello(g, l, p, h) {
    carrello(g, l, p);
    scatola(g, M.bianco, l * 0.86, 0.12, p * 0.66, 0, 0.9, 0, 0.04);
    const schermo = scatola(g, M.scuro, l * 0.62, 0.2, 0.03, 0, 1.0, 0.02, 0.012);
    schermo.rotation.x = -0.6;
    const luce = scatola(g, M.oro, l * 0.5, 0.012, 0.012, 0, 1.03, 0.075);
    luce.rotation.x = -0.6;
    tubo(g, M.grigio, 0.012, h - 0.95, l * 0.4, 0.95, -p * 0.3);
    const manipolo = scatola(g, M.metallo, 0.07, 0.05, 0.13, l * 0.4, h - 0.12, -p * 0.24, 0.02);
    manipolo.rotation.x = 0.5;
  },
  reformer(g, l, p, h, nome) {
    reformer(g, l, p, h, /rovere|emw|classic/i.test(nome));
  },
  halftower(g, l, p, h, nome) {
    reformer(g, l, p, 0.4, /rovere|emw|classic/i.test(nome));
    torre(g, p, h, l / 2 - 0.62, l / 2 - 0.03);
  },
  cadillac(g, l, p, h, nome) {
    const legno = /rovere|emw/i.test(nome);
    scatola(g, legno ? M.legno : M.bianco, l * 0.97, 0.12, p * 0.9, 0, 0.4, 0, 0.02);
    scatola(g, M.blu, l * 0.92, 0.07, p * 0.82, 0, 0.52, 0, 0.03);
    gambe(g, legno ? M.legno : M.bianco, l * 0.96, p * 0.9, 0.42, 0.08);
    torre(g, p, h, -l / 2 + 0.03, l / 2 - 0.03);
    const trapezio = tubo(g, M.legno, 0.018, p * 0.6, l * 0.1);
    trapezio.rotation.x = Math.PI / 2;
    trapezio.position.y = h * 0.66;
    for (const z of [-1, 1]) tubo(g, M.metallo, 0.006, h * 0.33, l * 0.1, h * 0.66, z * p * 0.28);
  },
  chair(g, l, p, h) {
    scatola(g, M.legno, l * 0.55, h - 0.09, p * 0.82, -l * 0.2, 0, 0, 0.02);
    scatola(g, M.blu, l * 0.56, 0.09, p * 0.84, -l * 0.2, h - 0.09, 0, 0.035);
    const pedale = scatola(g, M.scuro, l * 0.36, 0.05, p * 0.7, l * 0.27, h * 0.36, 0, 0.02);
    pedale.rotation.z = -0.12;
    for (const z of [-1, 1]) scatola(g, M.legno, l, 0.05, 0.06, 0, 0, z * p * 0.38);
  },
  barrel(g, l, p, h) {
    const arco = new Mesh(new CylinderGeometry(l * 0.3, l * 0.3, p * 0.75, 40, 1, false, 0, Math.PI), M.blu);
    arco.rotation.x = Math.PI / 2;
    arco.rotation.y = Math.PI / 2;
    arco.position.set(-l * 0.18, h - l * 0.3, 0);
    g.add(arco);
    for (const z of [-1, 1]) scatola(g, M.legno, l * 0.5, h - l * 0.3, 0.05, -l * 0.18, 0, z * p * 0.33);
    for (const z of [-1, 1]) scatola(g, M.legno, 0.05, h * 0.95, 0.05, l * 0.46, 0, z * p * 0.42);
    for (let y = 0.15; y < h * 0.95; y += 0.18) {
      const o = tubo(g, M.legno, 0.018, p * 0.85, l * 0.46);
      o.rotation.x = Math.PI / 2;
      o.position.y = y;
    }
    scatola(g, M.legno, l, 0.05, 0.06, 0, 0, 0);
  },
  corrector(g, l, p, h) {
    const arco = new Mesh(new CylinderGeometry(h, h, p * 0.95, 36, 1, false, 0, Math.PI), M.blu);
    arco.rotation.x = Math.PI / 2;
    arco.rotation.y = Math.PI / 2;
    arco.position.x = -l * 0.5 + h;
    g.add(arco);
    scatola(g, M.blu, Math.max(0.1, l - h * 1.6), h * 0.35, p * 0.95, l * 0.5 - (l - h * 1.6) / 2, 0, 0, 0.03);
  },
  pannello(g, l, p, h) {
    scatola(g, M.legno, l, 0.05, p, 0, 0, 0, 0.01);
    if (h > 1.2) torre(g, p, h, -l / 2 + 0.03, l / 2 - 0.03);
    else scatola(g, M.blu, l * 0.92, h * 0.5, p * 0.8, 0, 0.05, 0, 0.04);
  },
};

function modello(e: Elemento, pronta: () => void): Group {
  const g = new Group();
  if (e.forma !== 'carrello' || !figura(g, e, pronta)) disegni[e.forma](g, e.l, e.p, e.h, e.nome);
  g.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  return g;
}

const PAVIMENTI: Record<Stanza['pavimento'], { base: string; riga: string; doghe: boolean }> = {
  rovere: { base: '#d3ae7d', riga: '#b78f5d', doghe: true },
  chiaro: { base: '#e4d3b8', riga: '#cdb894', doghe: true },
  grigio: { base: '#c4c9cd', riga: '#aeb5ba', doghe: false },
  blu: { base: '#6f8fae', riga: '#6484a3', doghe: false },
};
const PARETI: Record<Stanza['pareti'], string> = { bianco: '#f3f4f3', sabbia: '#e9dcc6', salvia: '#cfdac9', azzurro: '#cfdeea' };

function tramaPavimento(tipo: Stanza['pavimento']): CanvasTexture {
  const { base, riga, doghe } = PAVIMENTI[tipo];
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const x = c.getContext('2d')!;
  x.fillStyle = base;
  x.fillRect(0, 0, 512, 512);
  x.strokeStyle = riga;
  x.lineWidth = 2;
  const n = doghe ? 8 : 2;
  for (let i = 0; i < n; i++) {
    const y = (i * 512) / n;
    if (doghe) {
      x.globalAlpha = 0.06 + ((i * 37) % 5) * 0.03;
      x.fillStyle = riga;
      x.fillRect(0, y, 512, 512 / n);
      x.globalAlpha = 1;
    }
    x.strokeRect(-4, y, 520, 512 / n);
    x.beginPath();
    const giunto = doghe ? (i * 197) % 512 : 256;
    x.moveTo(giunto, y);
    x.lineTo(giunto, y + 512 / n);
    x.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

export type ModoVista = '3d' | 'alto' | 'foto';

export class Studio3D {
  private renderer: WebGLRenderer;
  private scena = new Scene();
  private camera = new PerspectiveCamera(45, 1, 0.05, 600);
  private controlli: OrbitControls;
  private ambiente = new Group();
  private pezzi = new Group();
  private contorno: LineLoop;
  private terra: Mesh;
  private stanza!: Stanza;
  private planimetria: Texture | null = null;
  private inAttesa = false;
  private raggio = new Raycaster();
  private pavimento = new Plane(new Vector3(0, 1, 0), 0);
  private visti = new Map<number, Group>();
  private modo: ModoVista = '3d';
  private vista: Vista | null = null;
  private sole: DirectionalLight;
  oggetti: Oggetto[] = [];
  scelto: number | null = null;
  nomi = true;

  constructor(
    private tela: HTMLCanvasElement,
    private elementi: Map<string, Elemento>,
    private avvisa: { scelta: () => void; inizio: () => void; mosso: () => void },
  ) {
    this.renderer = new WebGLRenderer({ canvas: tela, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.scena.add(new HemisphereLight('#ffffff', '#b8b2a6', 1.9), new AmbientLight('#ffffff', 0.5));
    this.sole = new DirectionalLight('#fff6e6', 1.7);
    this.sole.castShadow = true;
    this.sole.shadow.mapSize.set(2048, 2048);
    this.sole.shadow.radius = 5;
    this.sole.shadow.bias = -0.0004;
    this.sole.shadow.normalBias = 0.02;
    this.scena.add(this.sole, this.sole.target, this.ambiente, this.pezzi);
    this.contorno = new LineLoop(new BufferGeometry(), new LineBasicMaterial({ color: '#e0a030' }));
    this.contorno.visible = false;
    this.scena.add(this.contorno);
    // nella vista sulla foto il pavimento è quello vero: si disegnano solo le ombre
    this.terra = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ opacity: 0.32 }));
    this.terra.rotation.x = -Math.PI / 2;
    this.terra.receiveShadow = true;
    this.terra.visible = false;
    this.scena.add(this.terra);

    this.controlli = new OrbitControls(this.camera, tela);
    this.controlli.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controlli.minDistance = 1;
    this.controlli.maxDistance = 400;
    this.controlli.addEventListener('change', () => this.chiedi());
    this.trascinamento();
    new ResizeObserver(() => this.misura()).observe(tela.parentElement!);
  }

  /** Un disegno per fotogramma, solo quando serve: a riposo non consuma batteria */
  chiedi() {
    if (this.inAttesa) return;
    this.inAttesa = true;
    requestAnimationFrame(() => {
      this.inAttesa = false;
      this.disegna();
    });
  }

  /** Prima di ogni fotogramma le foto si girano verso chi guarda e le targhette tengono la stessa grandezza */
  private disegna() {
    const { x, y, z } = this.camera.position;
    const alto = this.modo === 'alto';
    const punto = (2 * Math.tan((this.camera.fov * Math.PI) / 360)) / Math.max(1, this.tela.clientHeight);
    for (const g of this.visti.values()) {
      const f = g.userData.figura as Figura | undefined;
      const e = this.elementi.get(g.userData.id)!;
      if (f) {
        const piano = Math.hypot(x - g.position.x, z - g.position.z);
        const su = Math.atan2(Math.max(0, y - f.base - f.h / 2), piano);
        f.perno.rotation.y = (alto ? 0 : Math.atan2(x - g.position.x, z - g.position.z)) - g.rotation.y;
        f.perno.rotation.x = alto ? -Math.PI / 2 : -su * 0.45;
        f.perno.position.y = alto ? 1.4 : f.base;
        // dall'alto la foto sta sdraiata sul suo ingombro
        f.foglio.position.y = alto ? 0 : f.h / 2;
        f.foglio.scale.setScalar(alto ? 0.6 / Math.max(f.l, f.h) : 1);
      }
      const t = g.userData.targhetta as Sprite | undefined;
      if (t) {
        t.visible = this.nomi;
        const h = 20 * punto;
        t.scale.set(h * t.userData.forma, h, 1);
        if (alto) t.position.set(0, 1.5, 0).applyAxisAngle(new Vector3(0, 1, 0), -g.rotation.y);
        else t.position.set(0, (f ? f.base + f.h : e.h) + 0.06, 0);
        t.center.set(0.5, alto ? 2.4 : 0);
      }
    }
    if (this.nomi) this.separaTarghette(alto ? 2.4 : 0);
    this.renderer.render(this.scena, this.camera);
  }

  /** Se due nomi si coprono, quello più lontano sale finché si leggono entrambi */
  private separaTarghette(base: number) {
    const { clientWidth: l, clientHeight: a } = this.tela;
    this.scena.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    const messe: { x: number; y: number; largo: number }[] = [];
    const tutte = [...this.visti.values()]
      .map((g) => g.userData.targhetta as Sprite | undefined)
      .filter((t) => !!t)
      .map((t) => ({ t, p: t.getWorldPosition(new Vector3()).project(this.camera) }))
      .sort((m, n) => m.p.z - n.p.z);
    for (const { t, p } of tutte) {
      const largo = 20 * t.userData.forma;
      const x = ((p.x + 1) * l) / 2;
      let y = ((1 - p.y) * a) / 2 + base * 20;
      let su = 0;
      while (su < 12 && messe.some((m) => Math.abs(m.x - x) < (m.largo + largo) / 2 + 2 && Math.abs(m.y - y) < 21)) {
        y -= 7;
        su++;
      }
      messe.push({ x, y, largo });
      t.center.set(0.5, base - (su * 7) / 20);
    }
  }

  private misura() {
    const { clientWidth: l, clientHeight: h } = this.tela.parentElement!;
    if (!l || !h) return;
    this.renderer.setSize(l, h);
    this.camera.aspect = l / h;
    this.camera.updateProjectionMatrix();
    this.chiedi();
  }

  mostraStanza(stanza: Stanza, planimetria: Texture | null = this.planimetria) {
    this.stanza = stanza;
    this.planimetria = planimetria;
    this.ambiente.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry.dispose();
      if (o.material.map !== planimetria) o.material.map?.dispose();
      o.material.dispose();
    });
    this.ambiente.clear();
    const { l, p, h } = stanza;
    const trama = planimetria ?? tramaPavimento(stanza.pavimento);
    if (!planimetria) trama.repeat.set(l / 1.4, p / 1.4);
    const suolo = new Mesh(new PlaneGeometry(l, p), new MeshStandardMaterial({ map: trama, roughness: 0.8 }));
    suolo.rotation.x = -Math.PI / 2;
    suolo.receiveShadow = true;
    this.ambiente.add(suolo);
    if (stanza.conPareti) {
      // i muri si vedono solo da dentro: quelli davanti a chi guarda spariscono da soli
      const color = new Color(PARETI[stanza.pareti]);
      const muro = (largo: number, x: number, z: number, giro: number) => {
        const m = new Mesh(new PlaneGeometry(largo, h), new MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.16, roughness: 0.95 }));
        m.position.set(x, h / 2, z);
        m.rotation.y = giro;
        m.receiveShadow = true;
        const zoccolo = new Mesh(new PlaneGeometry(largo, 0.08), new MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }));
        zoccolo.position.set(0, -h / 2 + 0.04, 0.004);
        m.add(zoccolo);
        this.ambiente.add(m);
      };
      muro(l, 0, -p / 2, 0);
      muro(l, 0, p / 2, Math.PI);
      muro(p, -l / 2, 0, Math.PI / 2);
      muro(p, l / 2, 0, -Math.PI / 2);
    }
    const raggio = Math.max(l, p) * 0.75 + 1;
    this.sole.position.set(l * 0.35, 7 + raggio * 0.4, p * 0.45);
    Object.assign(this.sole.shadow.camera, { left: -raggio, right: raggio, top: raggio, bottom: -raggio, near: 0.5, far: 40 });
    this.sole.shadow.camera.updateProjectionMatrix();
    this.chiedi();
  }

  /** Allinea la scena all'elenco degli oggetti */
  aggiorna() {
    for (const [n, g] of this.visti)
      if (!this.oggetti.some((o) => o.n === n)) {
        this.pezzi.remove(g);
        g.traverse((o) => o instanceof Mesh && o.geometry.dispose());
        const t = g.userData.targhetta as Sprite | undefined;
        t?.material.map?.dispose();
        t?.material.dispose();
        this.visti.delete(n);
      }
    for (const o of this.oggetti) {
      let g = this.visti.get(o.n);
      if (!g) {
        const e = this.elementi.get(o.id)!;
        g = modello(e, () => this.chiedi());
        g.userData.n = o.n;
        g.userData.id = o.id;
        if (e.gruppo) g.add((g.userData.targhetta = targhetta(e.nome)));
        this.visti.set(o.n, g);
        this.pezzi.add(g);
      }
      g.position.set(o.x, 0, o.z);
      g.rotation.y = (o.r * Math.PI) / 180;
    }
    const o = this.oggetti.find((x) => x.n === this.scelto);
    this.contorno.visible = !!o;
    if (o) {
      const e = this.elementi.get(o.id)!;
      const [a, b] = [e.l / 2 + 0.05, e.p / 2 + 0.05];
      this.contorno.geometry.dispose();
      this.contorno.geometry = new BufferGeometry().setAttribute('position', new Float32BufferAttribute([-a, 0, -b, a, 0, -b, a, 0, b, -a, 0, b], 3));
      this.contorno.position.set(o.x, 0.015, o.z);
      this.contorno.rotation.y = (o.r * Math.PI) / 180;
      (this.contorno.material as LineBasicMaterial).color.set(this.tocca(o) ? '#d92d20' : '#e0a030');
    }
    this.chiedi();
  }

  /** Vero se l'oggetto si sovrappone a un altro (il tappetino può stare sotto tutto) */
  tocca(o: Oggetto): boolean {
    const con = (x: Oggetto) => ({ ...x, ...this.elementi.get(x.id)!, x: x.x, z: x.z });
    if (this.elementi.get(o.id)!.forma === 'tappetino') return false;
    return this.oggetti.some((a) => a.n !== o.n && this.elementi.get(a.id)!.forma !== 'tappetino' && siToccano(con(o), con(a)));
  }

  /** Sulla foto non si conoscono i muri: basta non perdere gli oggetti */
  sistema(o: Oggetto): Oggetto {
    const e = this.elementi.get(o.id)!;
    const { x, z } = dentro({ ...o, l: e.l, p: e.p }, this.modo === 'foto' ? { l: 24, p: 24 } : this.stanza);
    return { ...o, x, z };
  }

  private daPuntatore(ev: PointerEvent) {
    const r = this.tela.getBoundingClientRect();
    this.raggio.setFromCamera(new Vector2(((ev.clientX - r.left) / r.width) * 2 - 1, 1 - ((ev.clientY - r.top) / r.height) * 2), this.camera);
  }

  private trascinamento() {
    let scarto: Vector3 | null = null;
    let iniziato = false;
    const suolo = () => this.raggio.ray.intersectPlane(this.pavimento, new Vector3());
    // in cattura: decide prima dei controlli della vista se si sposta un oggetto o si gira la scena
    this.tela.addEventListener(
      'pointerdown',
      (ev) => {
        if (!ev.isPrimary || ev.button) return;
        this.daPuntatore(ev);
        const colpo = this.raggio.intersectObjects(this.pezzi.children, true)[0];
        let g: Object3D | null = colpo?.object ?? null;
        while (g && g.userData.n === undefined) g = g.parent;
        this.scelto = g ? g.userData.n : null;
        const p = g && suolo();
        const o = this.oggetti.find((x) => x.n === this.scelto);
        scarto = p && o ? new Vector3(o.x - p.x, 0, o.z - p.z) : null;
        iniziato = false;
        this.controlli.enabled = !scarto && this.modo !== 'foto';
        if (scarto) this.tela.setPointerCapture(ev.pointerId);
        this.aggiorna();
        this.avvisa.scelta();
      },
      { capture: true },
    );
    this.tela.addEventListener('pointermove', (ev) => {
      if (!scarto || !ev.isPrimary) return;
      this.daPuntatore(ev);
      const p = suolo();
      const i = this.oggetti.findIndex((x) => x.n === this.scelto);
      if (!p || i < 0) return;
      if (!iniziato) this.avvisa.inizio();
      iniziato = true;
      this.oggetti[i] = this.sistema({ ...this.oggetti[i], x: p.x + scarto.x, z: p.z + scarto.z });
      this.aggiorna();
    });
    const fine = () => {
      if (scarto && iniziato) this.avvisa.mosso();
      scarto = null;
      this.controlli.enabled = this.modo !== 'foto';
    };
    this.tela.addEventListener('pointerup', fine);
    this.tela.addEventListener('pointercancel', fine);
  }

  guarda(modo: ModoVista, vista: Vista | null = this.vista, foto?: { l: number; h: number }) {
    this.modo = modo;
    this.vista = vista;
    const { l, p } = this.stanza;
    const sullaFoto = modo === 'foto' && !!vista && !!foto;
    this.ambiente.visible = !sullaFoto;
    this.terra.visible = sullaFoto;
    this.controlli.enabled = !sullaFoto;
    if (sullaFoto) {
      const [x, y, z] = vista.assi.map((a) => new Vector3(...a));
      this.camera.position.set(...vista.posizione);
      this.camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
      this.camera.fov = (2 * Math.atan(foto.h / 2 / vista.f) * 180) / Math.PI;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      return this.chiedi();
    }
    // dall'alto si guarda da lontano con un obiettivo stretto: quasi nessuna prospettiva, come su una piantina
    this.camera.fov = modo === '3d' ? 45 : 8;
    const largo = Math.max(0.6, this.camera.aspect);
    this.controlli.enableRotate = modo === '3d';
    this.controlli.target.set(0, modo === '3d' ? 0.6 : 0, 0);
    if (modo === '3d') {
      const d = (Math.max(l / largo, p) * 1.12 + 2.4) * (largo < 1 ? 1.12 : 1);
      this.camera.position.set(d * 0.42, d * 0.72, d * 0.92);
    } else this.camera.position.set(0, Math.max(l / largo, p) * 7.9 + 3, 0.001);
    this.camera.updateProjectionMatrix();
    this.controlli.update();
    this.chiedi();
  }

  mostraOggetti(si: boolean) {
    this.pezzi.visible = si;
    this.contorno.visible = si && this.scelto !== null;
    this.chiedi();
  }

  /** Immagine da scaricare; con la foto della stanza sotto, se c'è */
  async immagine(sfondo?: CanvasImageSource): Promise<Blob | null> {
    const contorno = this.contorno.visible;
    this.contorno.visible = false;
    this.disegna();
    const c = document.createElement('canvas');
    c.width = this.tela.width;
    c.height = this.tela.height;
    const x = c.getContext('2d')!;
    x.fillStyle = '#eef2f6';
    x.fillRect(0, 0, c.width, c.height);
    if (sfondo) x.drawImage(sfondo, 0, 0, c.width, c.height);
    x.drawImage(this.tela, 0, 0);
    this.contorno.visible = contorno;
    this.chiedi();
    return new Promise((r) => c.toBlob(r, 'image/jpeg', 0.92));
  }
}

export function comeTrama(immagine: HTMLCanvasElement): Texture {
  const t = new CanvasTexture(immagine);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
