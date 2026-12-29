/** Grafica 3D di "Progetta il tuo studio": modelli semplici in misura reale, stanza, viste. I conti sono in studio.ts */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, CatmullRomCurve3, Color, CylinderGeometry, DirectionalLight, DoubleSide, Float32BufferAttribute, Group, HemisphereLight,
  LatheGeometry, LineBasicMaterial, LineLoop, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, Path, PCFShadowMap, PerspectiveCamera, Plane,
  PlaneGeometry, PMREMGenerator, Raycaster, Scene, ShadowMaterial, Shape, ShapeGeometry, SphereGeometry, SpotLight, Sprite, SpriteMaterial, SRGBColorSpace, TextureLoader,
  TubeGeometry, Vector2, Vector3, WebGLRenderer, type Texture,
} from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { dentro, siToccano, SUL_LORO_CARRELLO, type Elemento, type Oggetto, type Stanza, type Vista } from './studio';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { inMetri, MODULO, rilievoGrana, tramaAppoggio, tramaFuori, tramaLegno, tramaPavimento, tramaSpigolo, tramaVetri } from './trame3d';

const mat = (color: string, roughness = 0.7, metalness = 0) => new MeshStandardMaterial({ color, roughness, metalness });
const legno = tramaLegno();
const pelle = rilievoGrana(11, 5200, 1.6);
const stoffa = rilievoGrana(4, 9000, 0.8);
const similpelle = (color: string) => new MeshStandardMaterial({ color, roughness: 0.48, bumpMap: pelle, bumpScale: 0.6 });
const M = {
  blu: similpelle('#24466f'),
  notte: similpelle('#0f2138'),
  oro: mat('#e0a030', 0.4),
  bianco: mat('#f1f3f5', 0.38),
  grigio: mat('#bcc5cd', 0.4, 0.3),
  metallo: mat('#c9d0d6', 0.22, 0.95),
  scuro: mat('#23292f', 0.5),
  legno: new MeshStandardMaterial({ color: '#d2a468', map: legno, roughness: 0.52 }),
  verde: new MeshStandardMaterial({ color: '#3f7a49', roughness: 0.55, side: DoubleSide }),
  verde2: new MeshStandardMaterial({ color: '#5b9560', roughness: 0.55, side: DoubleSide }),
  terra: mat('#e7e3dc', 0.75),
  terriccio: mat('#3d2f26', 1),
  schermo: new MeshStandardMaterial({ color: '#0d1a2b', roughness: 0.15, emissive: '#2f6ea8', emissiveIntensity: 0.55 }),
  carta: new MeshStandardMaterial({ color: '#fbfcfc', roughness: 0.95, bumpMap: stoffa, bumpScale: 0.5 }),
  telo: new MeshStandardMaterial({ color: '#dbe6ec', roughness: 0.95, side: DoubleSide, bumpMap: stoffa, bumpScale: 0.8 }),
};
/** Metri coperti da una ripetizione della trama */
const GRANA = 0.7;
const GRANA_PELLE = 0.16;
const conGrana = (geo: BufferGeometry, m: MeshStandardMaterial) => (m.map ? inMetri(geo, GRANA) : m.bumpMap ? inMetri(geo, GRANA_PELLE) : geo);
type Mat = MeshStandardMaterial;

/** Scatola con la base alla quota y */
function scatola(g: Group, m: Mat, l: number, h: number, p: number, x = 0, y = 0, z = 0, tondo = 0) {
  const r = Math.min(tondo, l / 2.01, h / 2.01, p / 2.01);
  const o = new Mesh(conGrana(r > 0 ? new RoundedBoxGeometry(l, h, p, 4, r) : new BoxGeometry(l, h, p), m), m);
  o.position.set(x, y + h / 2, z);
  g.add(o);
  return o;
}
function tubo(g: Group, m: Mat, r: number, h: number, x = 0, y = 0, z = 0, r2 = r) {
  const o = new Mesh(new CylinderGeometry(r2, r, h, 28), m);
  o.position.set(x, y + h / 2, z);
  g.add(o);
  return o;
}
/** Cavo o corda che passa per i punti dati */
function cavo(g: Group, m: Mat, r: number, punti: [number, number, number][]) {
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(punti.map((p) => new Vector3(...p))), 32, r, 8), m));
}
/** Molla vera, a spirale, lungo x */
function molla(g: Group, da: number, a: number, y: number, z: number) {
  const giri = 26;
  const punti = Array.from({ length: giri * 8 + 1 }, (_, i) => {
    const t = i / (giri * 8);
    return new Vector3(da + (a - da) * t, y + Math.cos(t * giri * Math.PI * 2) * 0.014, z + Math.sin(t * giri * Math.PI * 2) * 0.014);
  });
  g.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(punti), giri * 8, 0.0028, 5), M.metallo));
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
  // spalliere, guide, molle, corde con le maniglie
  for (const z of [-1, 1]) {
    scatola(g, M.blu, 0.07, 0.13, 0.12, l * 0.08 + l * 0.2 - 0.03, piano * 0.87 + 0.06, z * p * 0.2, 0.025);
    scatola(g, M.metallo, l * 0.9, 0.015, 0.03, 0, base + piano * 0.2, z * (p / 2 - 0.09));
    tubo(g, M.metallo, 0.012, 0.22, l / 2 - 0.05, piano * 0.85, z * p * 0.36);
    const su = piano * 0.85 + 0.2;
    cavo(g, M.scuro, 0.005, [[l / 2 - 0.05, su, z * p * 0.36], [l * 0.36, su - 0.05, z * p * 0.33], [l * 0.24, piano + 0.12, z * p * 0.27]]);
    const maniglia = tubo(g, M.scuro, 0.014, 0.12, l * 0.24, 0, z * p * 0.27);
    maniglia.position.y = piano + 0.11;
    maniglia.rotation.x = Math.PI / 2;
  }
  for (const z of [-0.2, -0.1, 0, 0.1, 0.2]) molla(g, -l * 0.44, -l * 0.12, base + 0.06, z * p * 1.3);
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
      const foglio = new Mesh(new PlaneGeometry(h * forma, h), new MeshBasicMaterial({ map, side: DoubleSide, toneMapped: false, transparent: scontornata, alphaTest: scontornata ? 0.35 : 0 }));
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
  const s = new Sprite(new SpriteMaterial({ map, toneMapped: false, depthTest: false, sizeAttenuation: false }));
  s.renderOrder = 10;
  s.center.set(0.5, 0);
  s.userData.forma = c.width / c.height;
  return s;
}

const disegni: Record<Elemento['forma'], (g: Group, l: number, p: number, h: number, nome: string) => void> = {
  lettino(g, l, p, h) {
    scatola(g, M.bianco, l * 0.74, 0.07, p * 0.64, 0, 0.05, 0, 0.03);
    for (const x of [-1, 1]) for (const z of [-1, 1]) tubo(g, M.scuro, 0.035, 0.05, x * l * 0.3, 0, z * p * 0.28);
    // colonna di sollevamento con il soffietto
    for (let i = 0; i < 9; i++) scatola(g, M.scuro, l * (i % 2 ? 0.34 : 0.38), (h - 0.3) / 9, p * (i % 2 ? 0.26 : 0.28), 0, 0.12 + (i * (h - 0.3)) / 9, 0, 0.012);
    scatola(g, M.bianco, l * 0.84, 0.05, p * 0.94, 0, h - 0.17, 0, 0.02);
    for (const x of [-1, 1]) scatola(g, M.metallo, 0.025, 0.03, p * 0.6, x * l * 0.45, h - 0.15, p * 0.17, 0.008);
    scatola(g, M.blu, l, 0.1, p * 0.655, 0, h - 0.1, p * 0.17, 0.04);
    // testata con il foro per il viso
    for (const x of [-1, 1]) scatola(g, M.blu, l / 2 - 0.05, 0.1, p * 0.32, x * (l / 4 + 0.025), h - 0.1, -p * 0.335, 0.035);
    scatola(g, M.blu, 0.16, 0.1, p * 0.07, 0, h - 0.1, -p * 0.21, 0.03);
    scatola(g, M.blu, 0.16, 0.1, p * 0.1, 0, h - 0.1, -p * 0.445, 0.03);
    scatola(g, M.notte, 0.13, 0.02, p * 0.2, 0, h - 0.09, -p * 0.32);
    // lenzuolino di carta e cuscino a rullo
    scatola(g, M.carta, l * 0.8, 0.005, p * 0.63, 0, h, p * 0.17, 0.002);
    const orlo = scatola(g, M.carta, l * 0.8, 0.14, 0.004, 0, h - 0.135, p * 0.5);
    orlo.rotation.x = -0.04;
    const rullo = tubo(g, M.notte, 0.075, l * 0.72, 0, 0, p * 0.36);
    rullo.rotation.z = Math.PI / 2;
    rullo.position.y = h + 0.075;
    cavo(g, M.scuro, 0.006, [[l * 0.36, 0.09, p * 0.2], [l * 0.48, 0.02, p * 0.24], [l * 0.52, 0.02, p * 0.3]]);
    scatola(g, M.scuro, 0.12, 0.05, 0.16, l * 0.52, 0, p * 0.34, 0.02);
  },
  sgabello(g, l, _p, h) {
    const r = l * 0.45;
    const profilo = [[0, 0], [r - 0.02, 0], [r, 0.015], [r, 0.06], [r - 0.015, 0.078], [r - 0.05, 0.085], [0, 0.085]].map(([x, y]) => new Vector2(x, y));
    const seduta = new Mesh(new LatheGeometry(profilo, 40), M.blu);
    seduta.position.y = h - 0.085;
    g.add(seduta);
    tubo(g, M.scuro, 0.032, 0.18, 0, 0.09);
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
    for (const y of [0.1, 0.32, 0.54]) scatola(g, M.metallo, 0.12, 0.012, 0.015, l / 2 - 0.25, y + 0.08, p * 0.43, 0.004);
    scatola(g, M.scuro, 0.54, 0.33, 0.02, -0.1, h + 0.1, -p * 0.22, 0.008);
    scatola(g, M.schermo, 0.52, 0.3, 0.004, -0.1, h + 0.115, -p * 0.22 + 0.01);
    scatola(g, M.grigio, 0.2, 0.01, 0.15, -0.1, h, -p * 0.22, 0.004);
    scatola(g, M.scuro, 0.06, 0.025, 0.1, 0.2, h, p * 0.08, 0.012);
    scatola(g, M.carta, 0.21, 0.012, 0.3, -l * 0.36, h, p * 0.02);
    tubo(g, M.oro, 0.035, 0.09, -l * 0.4, h, -p * 0.3);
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
    const vetro = new Reflector(new PlaneGeometry(l - 0.03, h - 0.03), { textureWidth: 768, textureHeight: Math.round((768 * h) / l) });
    vetro.position.set(0, h / 2, p * 0.06);
    // i nomi non si riflettono: si leggerebbero al rovescio
    const rifletti = vetro.onBeforeRender;
    vetro.onBeforeRender = function (...a) {
      const nomi: Object3D[] = [];
      a[1].traverse((o) => o instanceof Sprite && o.visible && nomi.push(o));
      nomi.forEach((n) => (n.visible = false));
      rifletti.apply(this, a);
      nomi.forEach((n) => (n.visible = true));
    };
    g.add(vetro);
  },
  divisorio(g, l, _p, h) {
    for (const x of [-1, 0, 1]) tubo(g, M.metallo, 0.015, h, (x * (l - 0.03)) / 2);
    // tenda con le pieghe
    for (const x of [-1, 1]) {
      const largo = l / 2 - 0.05;
      const tenda = new PlaneGeometry(largo, h - 0.25, 90, 1);
      const v = tenda.attributes.position;
      for (let i = 0; i < v.count; i++) v.setZ(i, Math.sin((v.getX(i) / largo) * Math.PI * 18) * 0.018);
      tenda.computeVertexNormals();
      const m = new Mesh(tenda, M.telo);
      m.position.set((x * l) / 4, 0.2 + (h - 0.25) / 2, 0);
      g.add(m);
      const asta = tubo(g, M.metallo, 0.01, l / 2, (x * l) / 4);
      asta.rotation.z = Math.PI / 2;
      asta.position.y = h - 0.04;
    }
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
    const alto = h * 0.27;
    const r = l * 0.32;
    const vaso = new Mesh(new LatheGeometry([[0, 0], [r * 0.7, 0], [r * 0.78, 0.02], [r, alto], [r * 0.9, alto], [r * 0.86, alto - 0.04]].map(([x, y]) => new Vector2(x, y)), 40), M.terra);
    g.add(vaso);
    tubo(g, M.terriccio, r * 0.88, 0.01, 0, alto - 0.05);
    // foglie lunghe che si piegano verso l'esterno, a spirale
    for (let i = 0; i < 26; i++) {
      const t = i / 25;
      const lunga = h * (0.34 + 0.2 * (1 - t)) * (0.85 + ((i * 7) % 5) * 0.07);
      const larga = 0.075 + ((i * 3) % 4) * 0.012;
      const foglia = new PlaneGeometry(larga, lunga, 4, 12);
      const v = foglia.attributes.position;
      const cade = 1.5 - t * 1.05;
      for (let k = 0; k < v.count; k++) {
        const s = v.getY(k) / lunga + 0.5;
        const x = v.getX(k) * Math.sin(Math.PI * Math.min(1, 0.08 + s * 0.92)) ** 0.7;
        const a = s * cade;
        v.setXYZ(k, x, (Math.sin(a) / cade) * lunga, ((1 - Math.cos(a)) / cade) * lunga + Math.abs(x) * 0.5);
      }
      foglia.computeVertexNormals();
      const m = new Mesh(foglia, i % 3 ? M.verde : M.verde2);
      const da = alto + (h - alto) * 0.5 * t;
      m.position.y = da;
      m.rotation.y = i * 2.39996;
      g.add(m);
    }
    tubo(g, M.legno, 0.014, h * 0.42, 0, alto - 0.05, 0, 0.007);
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

const velo = (map: Texture, opacity: number) => new MeshBasicMaterial({ map, transparent: true, opacity, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
const APPOGGIO = velo(tramaAppoggio(), 0.5);
const SPIGOLO = velo(tramaSpigolo(), 0.75);

function modello(e: Elemento, pronta: () => void): Group {
  const g = new Group();
  if (e.forma !== 'carrello' || !figura(g, e, pronta)) disegni[e.forma](g, e.l, e.p, e.h, e.nome);
  g.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  if (e.forma !== 'tappetino') {
    // dove l'oggetto poggia, la luce non arriva: senza quest'ombra sembra galleggiare
    const largo = e.forma === 'sgabello' || e.forma === 'pianta' || e.forma === 'palla' ? 0.75 : 1;
    const appoggio = new Mesh(new PlaneGeometry(e.l * largo + 0.34, e.p * largo + 0.34), APPOGGIO);
    appoggio.rotation.x = -Math.PI / 2;
    appoggio.position.y = 0.006;
    appoggio.raycast = () => {};
    g.add(appoggio);
  }
  return g;
}

const PARETI: Record<Stanza['pareti'], string> = { bianco: '#f3f4f3', sabbia: '#e9dcc6', salvia: '#cfdac9', azzurro: '#cfdeea' };

const pavimenti = new Map<Stanza['pavimento'], MeshStandardMaterial>();
function pavimento(tipo: Stanza['pavimento']): MeshStandardMaterial {
  let m = pavimenti.get(tipo);
  if (!m) {
    const { colore, rilievo, lucido } = tramaPavimento(tipo);
    m = new MeshStandardMaterial({ map: colore, bumpMap: rilievo, bumpScale: 1.2, roughness: lucido, envMapIntensity: 0.7 });
    pavimenti.set(tipo, m);
  }
  return m;
}
const intonaco = rilievoGrana(9, 6500, 1.4);
const fuori = tramaFuori();
const OCCHI = 1.6;

export type ModoVista = '3d' | 'dentro' | 'alto' | 'foto';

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
  private raggi: SpotLight;
  private infisso: Group | null = null;
  private passeggiata = 0;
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
    this.renderer.toneMapping = NeutralToneMapping;
    // riflessi di una stanza vera su metalli, pavimento e similpelle
    const pmrem = new PMREMGenerator(this.renderer);
    this.scena.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scena.environmentIntensity = 0.5;
    pmrem.dispose();
    this.scena.add(new HemisphereLight('#ffffff', '#d6ccbd', 1.35));
    // il sole che entra dalla finestra: la trama lascia passare la luce solo dai vetri
    this.raggi = new SpotLight('#fff0d6', 11, 0, 0.2, 0, 0);
    this.raggi.castShadow = true;
    this.raggi.shadow.mapSize.set(1024, 1024);
    this.raggi.shadow.radius = 3;
    this.raggi.shadow.normalBias = 0.02;
    this.raggi.shadow.bias = -0.0006;
    this.scena.add(this.raggi, this.raggi.target);
    this.sole = new DirectionalLight('#fffaf2', 1.05);
    this.sole.castShadow = true;
    this.sole.shadow.mapSize.set(2048, 2048);
    this.sole.shadow.radius = 7;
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
    if (this.modo === 'dentro') this.restaDentro();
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
    // da fuori si vedrebbe il telaio senza il muro
    if (this.infisso) this.infisso.visible = x > -this.stanza.l / 2;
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
      .filter(({ p }) => p.z < 1)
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
    this.ambiente.traverse((o) => o instanceof Mesh && o.geometry.dispose());
    this.ambiente.clear();
    this.infisso = null;
    const { l, p, h } = stanza;
    const piano = new PlaneGeometry(l, p);
    if (!planimetria) {
      const uv = piano.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * l) / MODULO, (uv.getY(i) * p) / MODULO);
    }
    const suolo = new Mesh(piano, planimetria ? new MeshStandardMaterial({ map: planimetria, roughness: 0.8 }) : pavimento(stanza.pavimento));
    suolo.rotation.x = -Math.PI / 2;
    suolo.receiveShadow = true;
    this.ambiente.add(suolo);
    const finestra = stanza.conPareti && stanza.finestra;
    if (stanza.conPareti) {
      // i muri si vedono solo da dentro: quelli davanti a chi guarda spariscono da soli
      const color = new Color(PARETI[stanza.pareti]);
      const vernice = new MeshStandardMaterial({ color, bumpMap: intonaco, bumpScale: 0.35, roughness: 0.93, envMapIntensity: 0.8 });
      const battiscopa = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
      const largaF = Math.min(1.8, p * 0.5);
      const altaF = Math.min(1.35, h - 1.2);
      const centroF = 0.95 + altaF / 2;
      const muro = (largo: number, x: number, z: number, giro: number, buco = false) => {
        const sagoma = new Shape([new Vector2(-largo / 2, 0), new Vector2(largo / 2, 0), new Vector2(largo / 2, h), new Vector2(-largo / 2, h)]);
        if (buco) {
          const [a, b, c] = [largaF / 2, 0.95, 0.95 + altaF];
          sagoma.holes.push(new Path([new Vector2(-a, b), new Vector2(-a, c), new Vector2(a, c), new Vector2(a, b)]));
        }
        const m = new Group();
        const lastra = new Mesh(new ShapeGeometry(sagoma), vernice);
        lastra.receiveShadow = true;
        m.add(lastra);
        const zoccolo = new Mesh(new BoxGeometry(largo, 0.09, 0.014), battiscopa);
        zoccolo.position.set(0, 0.045, 0.007);
        zoccolo.receiveShadow = true;
        // il battiscopa segue il muro: si vede solo da dentro
        zoccolo.geometry.setIndex([...zoccolo.geometry.index!.array].slice(24, 30));
        m.add(zoccolo);
        // negli angoli arriva meno luce
        const ombra = (lungo: number, alto: number, y: number, xx: number, gira: number) => {
          const o = new Mesh(new PlaneGeometry(lungo, alto), SPIGOLO);
          o.position.set(xx, y, 0.003);
          o.rotation.z = gira;
          m.add(o);
        };
        ombra(largo, 0.5, 0.34, 0, 0);
        ombra(largo, 0.4, h - 0.2, 0, Math.PI);
        ombra(h, 0.45, h / 2, -largo / 2 + 0.225, -Math.PI / 2);
        ombra(h, 0.45, h / 2, largo / 2 - 0.225, Math.PI / 2);
        const terra = new Mesh(new PlaneGeometry(largo, 0.55), SPIGOLO);
        terra.rotation.set(-Math.PI / 2, 0, Math.PI);
        terra.position.set(0, 0.003, 0.275);
        m.add(terra);
        m.position.set(x, 0, z);
        m.rotation.y = giro;
        this.ambiente.add(m);
        return m;
      };
      muro(l, 0, -p / 2, 0);
      muro(l, 0, p / 2, Math.PI);
      const sinistra = muro(p, -l / 2, 0, Math.PI / 2, finestra);
      muro(p, l / 2, 0, -Math.PI / 2);
      if (finestra) {
        const f = new Group();
        const cielo = new Mesh(new PlaneGeometry(largaF * 1.5, altaF * 1.5), new MeshBasicMaterial({ map: fuori, toneMapped: false }));
        cielo.position.set(0, centroF, -0.25);
        f.add(cielo);
        const [a, b] = [largaF / 2, altaF / 2];
        for (const y of [-1, 1]) scatola(f, M.bianco, largaF + 0.08, 0.06, 0.16, 0, centroF + y * b - 0.03, -0.05, 0.008);
        for (const x of [-1, 0, 1]) scatola(f, M.bianco, x ? 0.06 : 0.08, altaF, x ? 0.16 : 0.05, x * a, centroF - b, x ? -0.05 : -0.04, 0.008);
        scatola(f, M.bianco, largaF + 0.24, 0.035, 0.2, 0, 0.915, 0.05, 0.01);
        scatola(f, M.metallo, 0.018, 0.12, 0.03, 0.05, centroF - 0.06, 0, 0.006);
        sinistra.add(f);
        this.infisso = f;
        const da = new Vector3(-l / 2 - 5.2, centroF + 4.1, 1.7);
        const a2 = new Vector3(-l / 2, centroF, 0);
        const distanza = da.distanceTo(a2);
        this.raggi.position.copy(da);
        this.raggi.target.position.copy(a2);
        this.raggi.angle = Math.atan((Math.hypot(largaF, altaF) / 2 / distanza) * (1 / 0.68));
        this.raggi.map?.dispose();
        this.raggi.map = tramaVetri(largaF / altaF);
        this.raggi.shadow.camera.near = distanza + 0.4;
        this.raggi.shadow.camera.far = distanza + 14;
        this.raggi.shadow.camera.updateProjectionMatrix();
      }
      // soffitto con i pannelli luminosi: si vede solo stando dentro
      const soffitto = new Mesh(new PlaneGeometry(l, p), new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.42 }));
      soffitto.rotation.x = Math.PI / 2;
      soffitto.position.y = h;
      this.ambiente.add(soffitto);
      const file = [Math.max(1, Math.round(l / 2.4)), Math.max(1, Math.round(p / 2.4))];
      for (let i = 0; i < file[0]; i++) for (let k = 0; k < file[1]; k++) {
        const luce = new Mesh(new PlaneGeometry(0.6, 0.6), new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
        luce.rotation.x = Math.PI / 2;
        luce.position.set(((i + 0.5) / file[0] - 0.5) * l, h - 0.004, ((k + 0.5) / file[1] - 0.5) * p);
        this.ambiente.add(luce);
      }
    }
    this.raggi.visible = finestra && this.modo !== 'foto';
    const raggio = Math.max(l, p) * 0.75 + 1;
    this.sole.position.set(l * 0.06, 7 + raggio * 0.4, p * 0.45);
    Object.assign(this.sole.shadow.camera, { left: -raggio, right: raggio, top: raggio, bottom: -raggio, near: 0.5, far: 40 });
    this.sole.shadow.camera.updateProjectionMatrix();
    this.chiedi();
  }

  /** Allinea la scena all'elenco degli oggetti */
  aggiorna() {
    for (const [n, g] of this.visti)
      if (!this.oggetti.some((o) => o.n === n)) {
        this.pezzi.remove(g);
        g.traverse((o) => {
          if (o instanceof Reflector) o.dispose();
          if (o instanceof Mesh) o.geometry.dispose();
        });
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
    let tocco: { x: number; y: number } | null = null;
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
        // da dentro gli oggetti riempiono la vista: si spostano solo dopo averli scelti con un tocco
        const giaScelto = !!g && g.userData.n === this.scelto;
        this.scelto = g ? g.userData.n : null;
        const p = g && suolo();
        const o = this.oggetti.find((x) => x.n === this.scelto);
        scarto = p && o && (this.modo !== 'dentro' || giaScelto) ? new Vector3(o.x - p.x, 0, o.z - p.z) : null;
        iniziato = false;
        tocco = this.modo === 'dentro' && !g ? { x: ev.clientX, y: ev.clientY } : null;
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
    this.tela.addEventListener('pointerup', (ev) => {
      // dentro la stanza: un tocco sul pavimento e ci si va
      if (tocco && Math.hypot(ev.clientX - tocco.x, ev.clientY - tocco.y) < 6) {
        this.daPuntatore(ev);
        const p = suolo();
        if (p) this.vai(p.x, p.z);
      }
      tocco = null;
      fine();
    });
    this.tela.addEventListener('pointercancel', fine);
  }

  /** Dentro la stanza la testa gira sul posto: il punto guardato sta a un palmo dagli occhi */
  private restaDentro() {
    const { l, p, h } = this.stanza;
    const c = this.camera.position;
    const x = Math.min(Math.max(c.x, -l / 2 + 0.3), l / 2 - 0.3);
    const z = Math.min(Math.max(c.z, -p / 2 + 0.3), p / 2 - 0.3);
    const y = Math.min(OCCHI, h - 0.3);
    const d = new Vector3(x - c.x, y - c.y, z - c.z);
    if (d.lengthSq() < 1e-10) return;
    c.add(d);
    this.controlli.target.add(d);
    this.camera.updateMatrixWorld();
  }

  private vai(x: number, z: number) {
    const giro = ++this.passeggiata;
    const da = this.camera.position.clone();
    const { l, p } = this.stanza;
    const a = new Vector3(Math.min(Math.max(x, -l / 2 + 0.3), l / 2 - 0.3), da.y, Math.min(Math.max(z, -p / 2 + 0.3), p / 2 - 0.3));
    const dura = matchMedia('(prefers-reduced-motion: reduce)').matches ? 1 : 650;
    const inizio = performance.now();
    const passo = (ora: number) => {
      if (giro !== this.passeggiata || this.modo !== 'dentro') return;
      const t = Math.min(1, Math.max(0, (ora - inizio) / dura));
      const nuova = da.clone().lerp(a, t * t * (3 - 2 * t));
      this.controlli.target.add(nuova.clone().sub(this.camera.position));
      this.camera.position.copy(nuova);
      this.chiedi();
      if (t < 1) requestAnimationFrame(passo);
    };
    requestAnimationFrame(passo);
  }

  /** Dentro la stanza con la tastiera: avanti e indietro di mezzo metro, oppure si gira la testa */
  cammina(avanti: number, gira: number) {
    const verso = this.controlli.target.clone().sub(this.camera.position);
    if (gira) {
      this.controlli.target.copy(this.camera.position).add(verso.applyAxisAngle(new Vector3(0, 1, 0), gira));
      this.camera.lookAt(this.controlli.target);
      return this.chiedi();
    }
    verso.setY(0).normalize().multiplyScalar(avanti);
    this.vai(this.camera.position.x + verso.x, this.camera.position.z + verso.z);
  }

  guarda(modo: ModoVista, vista: Vista | null = this.vista, foto?: { l: number; h: number }) {
    this.modo = modo;
    this.vista = vista;
    const { l, p } = this.stanza;
    const sullaFoto = modo === 'foto' && !!vista && !!foto;
    this.ambiente.visible = !sullaFoto;
    this.terra.visible = sullaFoto;
    this.controlli.enabled = !sullaFoto;
    this.raggi.visible = !sullaFoto && this.stanza.conPareti && this.stanza.finestra;
    const dentro = modo === 'dentro';
    this.passeggiata++;
    this.controlli.enableZoom = this.controlli.enablePan = !dentro;
    this.controlli.rotateSpeed = dentro ? -0.45 : 1;
    this.controlli.minDistance = dentro ? 0.01 : 1;
    this.controlli.maxPolarAngle = dentro ? Math.PI * 0.8 : Math.PI / 2 - 0.03;
    this.controlli.minPolarAngle = dentro ? Math.PI * 0.25 : 0;
    if (sullaFoto) {
      const [x, y, z] = vista.assi.map((a) => new Vector3(...a));
      this.camera.position.set(...vista.posizione);
      this.camera.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(x, y, z));
      this.camera.fov = (2 * Math.atan(foto.h / 2 / vista.f) * 180) / Math.PI;
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
      return this.chiedi();
    }
    if (dentro) {
      // da un angolo davanti, quello più libero, all'altezza degli occhi e verso il fondo
      const libero = (x: number) => Math.min(9, ...this.oggetti.map((o) => Math.hypot(o.x - x, o.z - p / 2)));
      const lato = libero(l / 2) + 0.9 >= libero(-l / 2) ? 1 : -1;
      this.camera.fov = this.camera.aspect < 1 ? 78 : 62;
      this.camera.position.set(lato * (l / 2 - 0.35), OCCHI, p / 2 - 0.35);
      const verso = new Vector3(-lato * l * 0.2, 0.95, -p * 0.2).sub(this.camera.position).normalize().multiplyScalar(0.1);
      this.controlli.target.copy(this.camera.position).add(verso);
      this.camera.updateProjectionMatrix();
      this.controlli.update();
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
