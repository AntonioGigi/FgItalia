/** Lo studio con più stanze in 3D. Muri e misure arrivano da piano.ts */
import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, SRGBColorSpace, Vector3, type Material,
} from 'three';
import { fuori, intonaco, M, pavimento, PARETI, scatola } from './studio3d';
import { inMetri, MODULO } from './trame3d';
import type { Mappa, Pezzo, Vano } from './piano';
import type { Stanza } from './studio';

/** A che altezza si tagliano i muri per guardare dentro da fuori */
const TAGLIO = 1.15;
const ALTA_PORTA = 2.1;

export interface Piano3D {
  /** muri tagliati: viste 3D e dall'alto */
  basso: Group;
  /** muri interi, soffitti e cielo: vista "Entra" */
  alto: Group;
  suolo: Group;
  nomi: Group;
  /** la finestra più grande sull'esterno: da lì entra il sole */
  sole: { centro: Vector3; verso: Vector3; largo: number; alto: number } | null;
}

/** Superficie orizzontale fatta di rettangoli, con la trama in metri */
function distesa(rett: [number, number, number, number][], y: number, su: boolean): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  for (const [x0, z0, x1, z1] of rett) {
    const v = su ? [[x0, z0], [x0, z1], [x1, z1], [x0, z0], [x1, z1], [x1, z0]] : [[x0, z0], [x1, z1], [x0, z1], [x0, z0], [x1, z0], [x1, z1]];
    for (const [x, z] of v) {
      pos.push(x, y, z);
      uv.push(x / MODULO, -z / MODULO);
    }
  }
  const g = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3)).setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
}

function scritta(v: Vano): Mesh {
  const c = document.createElement('canvas');
  const x = c.getContext('2d')!;
  const misura = `${v.area.toLocaleString('it-IT', { maximumFractionDigits: v.area < 10 ? 1 : 0 })} m²`;
  const [grande, piccolo] = ['800 84px "Plus Jakarta Sans", system-ui, sans-serif', '600 58px "Plus Jakarta Sans", system-ui, sans-serif'];
  x.font = grande;
  c.width = Math.ceil(Math.max(x.measureText(v.nome).width, 260)) + 40;
  c.height = 200;
  x.fillStyle = '#0f2138';
  x.textAlign = 'center';
  x.font = grande;
  x.fillText(v.nome, c.width / 2, 88);
  x.font = piccolo;
  x.fillText(misura, c.width / 2, 168);
  const map = new CanvasTexture(c);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 8;
  // sta nella stanza anche quando è stretta
  const largo = Math.min(v.l * 0.8, (c.width / 200) * Math.min(1.1, v.p * 0.45));
  const m = new Mesh(new PlaneGeometry(largo, (largo * 200) / c.width), new MeshBasicMaterial({ map, transparent: true, opacity: 0.72, depthWrite: false, toneMapped: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.set(v.x, 0.013, v.z);
  return m;
}

export function costruisciPiano(mappa: Mappa, stanza: Stanza): Piano3D {
  const { h } = stanza;
  const [basso, alto, suolo, nomi] = [new Group(), new Group(), new Group(), new Group()];
  const vernice = new MeshStandardMaterial({ color: new Color(PARETI[stanza.pareti]), bumpMap: intonaco, bumpScale: 0.35, roughness: 0.93, envMapIntensity: 0.8 });
  const sezione = new MeshStandardMaterial({ color: '#33475f', roughness: 0.9, envMapIntensity: 0.3 });
  const zoccolo = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.45 });
  const anta3 = new MeshStandardMaterial({ color: '#d8bd95', roughness: 0.55 });
  const taglioVetro = new MeshStandardMaterial({ color: '#7fb6d9', roughness: 0.4 });
  const vetro = new MeshStandardMaterial({ color: '#cfe4ee', roughness: 0.05, transparent: true, opacity: 0.28, envMapIntensity: 1.4 });

  for (const v of mappa.vani) {
    const rett = mappa.rettangoli(v.n);
    // il pavimento entra di poco sotto i muri, così non restano fessure
    const m = mappa.passo * 0.6;
    const terra = new Mesh(distesa(rett.map(([a, b, c, d]) => [a - m, b - m, c + m, d + m]), 0, true), pavimento(v.pavimento ?? stanza.pavimento));
    terra.receiveShadow = true;
    suolo.add(terra);
    nomi.add(scritta(v));
    const soffitto = new Mesh(distesa(rett.map(([a, b, c, d]) => [a - m, b - m, c + m, d + m]), h, false), new MeshStandardMaterial({ color: '#ffffff', roughness: 1, emissive: '#ffffff', emissiveIntensity: 0.42 }));
    alto.add(soffitto);
    const [nx, nz] = [Math.max(1, Math.round(v.l / 2.4)), Math.max(1, Math.round(v.p / 2.4))];
    const [cx, cz] = [Math.min(...rett.map((r) => r[0])) + v.l / 2, Math.min(...rett.map((r) => r[1])) + v.p / 2];
    for (let i = 0; i < nx; i++) for (let k = 0; k < nz; k++) {
      const [x, z] = [cx + ((i + 0.5) / nx - 0.5) * v.l, cz + ((k + 0.5) / nz - 0.5) * v.p];
      if (![[-0.35, -0.35], [0.35, 0.35], [-0.35, 0.35], [0.35, -0.35]].every(([a, b]) => mappa.vanoIn(x + a, z + b)?.n === v.n)) continue;
      const luce = new Mesh(new PlaneGeometry(0.6, 0.6), new MeshBasicMaterial({ color: '#ffffff', toneMapped: false }));
      luce.rotation.x = Math.PI / 2;
      luce.position.set(x, h - 0.004, z);
      alto.add(luce);
    }
  }

  /** Tratto di muro da y0 a y1 in tutte e due le versioni */
  const tratto = (q: Pezzo, y0: number, y1: number) => {
    for (const [g, tetto] of [[basso, TAGLIO], [alto, h]] as const) {
      const su = Math.min(y1, tetto);
      if (su - y0 < 0.01) continue;
      const tagliato = g === basso && su === TAGLIO;
      const facce: Material[] = [vernice, vernice, tagliato ? sezione : vernice, vernice, vernice, vernice];
      const o = new Mesh(inMetri(new BoxGeometry(q.l, su - y0, q.p), 1), facce);
      o.position.set(q.x, (y0 + su) / 2, q.z);
      o.rotation.y = (q.r * Math.PI) / 180;
      o.castShadow = o.receiveShadow = true;
      g.add(o);
      if (y0 === 0) {
        const b = new Mesh(new BoxGeometry(q.l, 0.09, q.p + 0.024), zoccolo);
        b.position.set(q.x, 0.045, q.z);
        b.rotation.y = o.rotation.y;
        b.receiveShadow = true;
        g.add(b);
      }
    }
  };
  let sole: Piano3D['sole'] = null;
  for (const q of mappa.pezzi) {
    if (q.tipo === 'pieno') { tratto(q, 0, h); continue; }
    const giro = (q.r * Math.PI) / 180;
    // che cosa c'è dai due lati del muro
    const lato = (v: number) => mappa.vanoIn(q.x + Math.sin(giro) * v * (q.p / 2 + 0.2), q.z + Math.cos(giro) * v * (q.p / 2 + 0.2));
    const [avanti, dietro] = [lato(1), lato(-1)];
    const pezzo = () => {
      const g = new Group();
      g.position.set(q.x, 0, q.z);
      g.rotation.y = giro;
      return g;
    };
    if (q.tipo === 'finestra') {
      const [da, a] = [0.95, Math.min(2.3, h - 0.3)];
      tratto(q, 0, da);
      tratto(q, a, h);
      for (const [g, tetto] of [[basso, TAGLIO], [alto, a]] as const) {
        const f = pezzo();
        const alta = tetto - da;
        const s = Math.min(0.09, q.p * 0.7);
        const ante = Math.max(1, Math.round(q.l / 0.9));
        for (let i = 0; i <= ante; i++) scatola(f, M.bianco, 0.055, alta, s, (i / ante - 0.5) * (q.l - 0.055), da, 0, 0.006);
        scatola(f, M.bianco, q.l, 0.055, s, 0, da, 0, 0.006);
        if (g === alto) scatola(f, M.bianco, q.l, 0.055, s, 0, a - 0.055, 0, 0.006);
        scatola(f, M.bianco, q.l + 0.08, 0.03, q.p + 0.09, 0, da - 0.03, 0, 0.008);
        // da fuori la striscia azzurra dice subito dove sono le finestre
        if (g === basso) scatola(f, taglioVetro, q.l - 0.06, 0.02, q.p * 0.6, 0, tetto - 0.02);
        const lastra = new Mesh(new BoxGeometry(q.l, alta, 0.008), vetro);
        lastra.position.y = da + alta / 2;
        f.add(lastra);
        // verso l'esterno si vede il cielo
        if (g === alto && !(avanti && dietro)) {
          const cielo = new Mesh(new PlaneGeometry(q.l * 1.7, alta * 1.7), new MeshBasicMaterial({ map: fuori, toneMapped: false }));
          const v = avanti ? -1 : 1;
          cielo.position.set(0, da + alta / 2, v * (q.p / 2 + 0.3));
          cielo.rotation.y = v > 0 ? Math.PI : 0;
          f.add(cielo);
          if (!sole || q.l > sole.largo) sole = { centro: new Vector3(q.x, da + alta / 2, q.z), verso: new Vector3(Math.sin(giro) * v, 0, Math.cos(giro) * v), largo: q.l, alto: alta };
        }
        g.add(f);
      }
      continue;
    }
    const alta = q.tipo === 'porta' ? Math.min(ALTA_PORTA, h - 0.1) : Math.min(2.35, h - 0.15);
    tratto(q, alta, h);
    // il pavimento continua sotto la porta
    const soglia = new Mesh(new PlaneGeometry(q.l, q.p + 0.02), pavimento((avanti ?? dietro)?.pavimento ?? stanza.pavimento));
    const uv = soglia.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * q.l) / MODULO, (uv.getY(i) * q.p) / MODULO);
    soglia.rotation.set(-Math.PI / 2, 0, giro);
    soglia.position.set(q.x, 0.001, q.z);
    soglia.receiveShadow = true;
    suolo.add(soglia);
    for (const [g, tetto] of [[basso, TAGLIO], [alto, alta]] as const) {
      const f = pezzo();
      for (const v of [-1, 1]) scatola(f, M.bianco, 0.05, tetto, q.p + 0.05, v * (q.l / 2 - 0.025), 0, 0, 0.006);
      if (g === alto) scatola(f, M.bianco, q.l, 0.05, q.p + 0.05, 0, alta - 0.05, 0, 0.006);
      if (q.tipo === 'porta') {
        // si apre nella stanza più piccola, mai verso la strada
        const v = !dietro || (avanti && avanti.area <= dietro.area) ? 1 : -1;
        const due = q.l > 1.25;
        for (const k of due ? [-1, 1] : [-1]) {
          const anta = new Group();
          const largo = (q.l - 0.1) / (due ? 2 : 1);
          scatola(anta, anta3, largo, tetto - (g === alto ? 0.06 : 0), 0.042, (-k * largo) / 2, 0.005, 0, 0.004);
          if (g === alto || TAGLIO > 1.05) for (const s of [-1, 1]) scatola(anta, M.metallo, 0.12, 0.02, 0.02, -k * (largo - 0.1), 1.02, s * 0.05, 0.008);
          anta.position.set(k * (q.l / 2 - 0.05), 0, v * (q.p / 2));
          anta.rotation.y = k * v * 1.36;
          f.add(anta);
        }
      }
      g.add(f);
    }
  }
  for (const g of [basso, alto]) g.traverse((o) => o instanceof Mesh && o.material !== vetro && !(o.material instanceof MeshBasicMaterial) && (o.castShadow = o.receiveShadow = true));
  // la luce artificiale della scena viene dall'alto: il soffitto non deve fermarla
  alto.traverse((o) => { if (o instanceof Mesh && o.material instanceof MeshStandardMaterial && o.material.emissiveIntensity === 0.42) o.castShadow = false; });
  return { basso, alto, suolo, nomi, sole };
}
