/**
 * Demo 3D della BACK4: il terapista vede dall'alto il paziente prono sul lettino e muove il
 * manipolo TX sulla schiena. Il calore cresce dove passa, con colore e intensità delle correnti
 * TECAR in erogazione sullo schermo del simulatore (evento "back4:stato"); le stimolazioni
 * (Hi-TENS, Hi-EMS) si vedono come impulsi intorno al manipolo.
 * Manichino, carrello, manipoli, bracciale ed elettrodi sono modellati nel codice sulle foto della
 * BACK4 vera (nessun file 3D da scaricare).
 */
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { CSS3DObject, CSS3DRenderer } from 'three/examples/jsm/renderers/CSS3DRenderer.js';

interface CorrenteInErogazione {
  id: string;
  nome: string;
  colore: string;
  tipo: 'tecar' | 'stimolazione';
  intensita: number;
  frequenza?: string;
}

interface StatoSeduta {
  inCorso: boolean;
  correnti: CorrenteInErogazione[];
}

const PELLE = 0xc4977a;
const PANTALONCINI = 0x1b3557;
const LETTINO = 0x1f3a5f;
const MASSIMO_PUNTI = 160;

/** Larghezza in pixel con cui lo schermo vero del simulatore viene "montato" sulla macchina 3D */
const SCHERMO_PX = { larghezza: 900, altezza: 600 };

export function avvia3D(contenitore: HTMLElement, schermo?: HTMLElement) {
  // ——— motore ———
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.92;
  contenitore.append(renderer.domElement);

  // lo schermo interattivo della BACK4 (HTML vero) sta sopra la scena, posizionato in 3D sul display della macchina
  const css = new CSS3DRenderer();
  css.domElement.className = 'scena3d__html';
  contenitore.append(css.domElement);
  // sicurezza in più per i browser senza "overflow: clip": se qualcosa fa scorrere i livelli, li riporto a zero
  for (const el of [contenitore, css.domElement])
    el.addEventListener('scroll', () => {
      el.scrollTop = 0;
      el.scrollLeft = 0;
    }, true);
  const scenaHtml = new THREE.Scene();
  // lo schermo HTML si calcola in una scena 1000 volte più grande: con scale minuscole il browser
  // sbaglia (per arrotondamento) il punto toccato col dito sugli elementi trasformati in 3D
  const K = 1000;
  const cameraHtml = new THREE.PerspectiveCamera();

  const scena = new THREE.Scene();
  scena.background = new THREE.Color(0xe9e6e1);
  scena.fog = new THREE.Fog(0xe9e6e1, 7, 14);
  // riflessi realistici su alluminio e acciaio: ambiente "stanza" generato al volo
  const pmrem = new THREE.PMREMGenerator(renderer);
  const ambiente = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scena.environment = ambiente;
  scena.environmentIntensity = 0.55;

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
  // due inquadrature: dall'alto come il terapista, oppure di lato
  // in orizzontale il paziente è disteso sullo schermo; sul telefono in verticale, con la testa in alto
  const VISTE = {
    alto: { pos: new THREE.Vector3(-0.12, 2.45, 1.1), guarda: new THREE.Vector3(-0.15, 0.78, 0.02), su: new THREE.Vector3(0, 1, 0) },
    lato: { pos: new THREE.Vector3(-1.0, 1.75, 2.35), guarda: new THREE.Vector3(-0.2, 0.8, 0), su: new THREE.Vector3(0, 1, 0) },
    altoVerticale: { pos: new THREE.Vector3(-0.08, 3.05, 0.02), guarda: new THREE.Vector3(-0.08, 0.78, 0), su: new THREE.Vector3(-1, 0, 0) },
    latoVerticale: { pos: new THREE.Vector3(-2.3, 2.1, 1.2), guarda: new THREE.Vector3(-0.3, 0.8, 0), su: new THREE.Vector3(0, 1, 0) },
  };
  let vista: 'alto' | 'lato' | 'macchina' = 'alto';
  let verticale = false;
  // vista "macchina": davanti al display, calcolata dalla posizione del pannello (più vicina su telefono)
  const vistaMacchina = { pos: new THREE.Vector3(), guarda: new THREE.Vector3(), su: new THREE.Vector3(0, 1, 0) };
  const inquadratura = () => (vista === 'macchina' ? vistaMacchina : VISTE[verticale ? (`${vista}Verticale` as const) : vista]);
  const guardaAttuale = VISTE.alto.guarda.clone();
  camera.position.copy(VISTE.alto.pos);
  camera.lookAt(guardaAttuale);

  scena.add(new THREE.HemisphereLight(0xffffff, 0xa89f94, 0.8));
  const sole = new THREE.DirectionalLight(0xfff6ea, 1.9);
  sole.position.set(1.5, 4, 2);
  sole.castShadow = true;
  sole.shadow.mapSize.set(2048, 2048);
  sole.shadow.bias = -0.0004;
  sole.shadow.camera.left = -2.4;
  sole.shadow.camera.right = 2;
  sole.shadow.camera.top = 2;
  sole.shadow.camera.bottom = -2;
  sole.shadow.radius = 4;
  scena.add(sole);

  // ——— trame disegnate al volo (niente immagini da scaricare) ———
  function trama(larghezza: number, altezza: number, disegna: (g: CanvasRenderingContext2D) => void, ripeti?: [number, number]) {
    const c = document.createElement('canvas');
    c.width = larghezza;
    c.height = altezza;
    disegna(c.getContext('2d')!);
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    if (ripeti) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(...ripeti);
    }
    return t;
  }

  // ——— stanza e lettino ———
  // pavimento a piastrelle chiare come nello studio delle foto
  const piastrelle = trama(
    512,
    512,
    (g) => {
      g.fillStyle = '#a79d90';
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 4; i++)
        for (let j = 0; j < 4; j++) {
          g.fillStyle = `hsl(34 ${10 + ((i * 7 + j * 3) % 5)}% ${68 + ((i * 5 + j * 11) % 6)}%)`;
          g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124);
        }
    },
    [10, 10],
  );
  const pavimento = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ map: piastrelle, roughness: 0.55 }));
  pavimento.rotation.x = -Math.PI / 2;
  pavimento.receiveShadow = true;
  scena.add(pavimento);
  // parete di fondo con il battiscopa
  const parete = new THREE.Mesh(new THREE.PlaneGeometry(20, 4), new THREE.MeshStandardMaterial({ color: 0xe6e0d6, roughness: 0.95 }));
  parete.position.set(0, 2, -1.25);
  parete.receiveShadow = true;
  const battiscopa = new THREE.Mesh(new THREE.BoxGeometry(20, 0.08, 0.015), new THREE.MeshStandardMaterial({ color: 0x7a5a3c, roughness: 0.6 }));
  battiscopa.position.set(0, 0.04, -1.24);
  scena.add(parete, battiscopa);

  const materialeLettino = new THREE.MeshStandardMaterial({ color: LETTINO, roughness: 0.42, metalness: 0.02 });
  const materialeMetallo = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.85, roughness: 0.28 });
  const telaioLettino = new THREE.MeshStandardMaterial({ color: 0xe8eaec, metalness: 0.6, roughness: 0.35 });
  // materasso imbottito con gli spigoli arrotondati
  const piano = new THREE.Mesh(new RoundedBoxGeometry(2.05, 0.1, 0.72, 4, 0.04), materialeLettino);
  piano.position.set(-0.05, 0.7, 0);
  piano.castShadow = piano.receiveShadow = true;
  scena.add(piano);
  // lenzuolino di carta sul lettino
  const carta = new THREE.Mesh(new THREE.PlaneGeometry(2.0, 0.52), new THREE.MeshStandardMaterial({ color: 0xfbfaf7, roughness: 0.9 }));
  carta.rotation.x = -Math.PI / 2;
  carta.position.set(-0.05, 0.7505 + 0.0005, 0);
  carta.receiveShadow = true;
  scena.add(carta);
  const telaio = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.05, 0.6), telaioLettino);
  telaio.position.set(-0.05, 0.625, 0);
  scena.add(telaio);
  for (const x of [-0.95, 0.85])
    for (const z of [-0.26, 0.26]) {
      const gamba = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.6), telaioLettino);
      gamba.position.set(x, 0.31, z);
      gamba.castShadow = true;
      const piede = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.015, 16), new THREE.MeshStandardMaterial({ color: 0x222222 }));
      piede.position.set(x, 0.008, z);
      scena.add(gamba, piede);
    }

  // ——— paziente prono (manichino) ———
  // corpo "a sezioni": per ogni punto lungo il corpo una sezione ellittica morbida, unite in una
  // superficie continua (niente pezzi staccati); i colori dei vertici fanno pelle e pantaloncini
  const pelleColore = new THREE.Color(PELLE);
  const stoffaColore = new THREE.Color(PANTALONCINI);
  const pelle = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.58 });
  const corpo = new THREE.Group();
  scena.add(corpo);
  const parti: THREE.Mesh[] = [];
  const Y = 0.75; // piano del lettino
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  /** sezione: x lungo il corpo, z del centro, mezza larghezza, altezza sopra e sotto il centro */
  type Sezione = [x: number, z: number, larghezza: number, sopra: number, sotto: number];
  const catmull = (p0: number, p1: number, p2: number, p3: number, t: number) =>
    0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

  function segmento(
    sezioni: Sezione[],
    opzioni: { passi?: number; giri?: number; forma?: number; stoffa?: (x: number) => boolean; rilievo?: (x: number, z: number, sopra: boolean) => number } = {},
  ) {
    const { passi = 8, giri = 40, forma = 2.4 } = opzioni;
    // sezioni intermedie morbide (Catmull-Rom su ogni misura)
    const fitte: Sezione[] = [];
    for (let i = 0; i < sezioni.length - 1; i++)
      for (let k = 0; k < passi; k++) {
        const t = k / passi;
        const a = sezioni[Math.max(0, i - 1)];
        const b = sezioni[i];
        const c = sezioni[i + 1];
        const d = sezioni[Math.min(sezioni.length - 1, i + 2)];
        fitte.push([0, 1, 2, 3, 4].map((j) => catmull(a[j], b[j], c[j], d[j], t)) as Sezione);
      }
    fitte.push(sezioni[sezioni.length - 1]);

    const pos: number[] = [];
    const col: number[] = [];
    const indici: number[] = [];
    const esponente = 2 / forma;
    for (const [x, zc, a, su, giu] of fitte) {
      const colore = opzioni.stoffa?.(x) ? stoffaColore : pelleColore;
      for (let g = 0; g < giri; g++) {
        const th = (g / giri) * Math.PI * 2;
        const c = Math.cos(th);
        const sn = Math.sin(th);
        const z = zc + a * Math.sign(c) * Math.abs(c) ** esponente;
        const sopra = sn >= 0;
        let y = Y + giu + (sopra ? su : giu) * Math.sign(sn) * Math.abs(sn) ** esponente;
        if (sopra && opzioni.rilievo) y += opzioni.rilievo(x, z, true) * sn;
        pos.push(x, Math.max(Y + 0.002, y), z);
        col.push(colore.r, colore.g, colore.b);
      }
    }
    const anelli = fitte.length;
    for (let r = 0; r < anelli - 1; r++)
      for (let g = 0; g < giri; g++) {
        const a = r * giri + g;
        const b = r * giri + ((g + 1) % giri);
        const c = (r + 1) * giri + g;
        const d = (r + 1) * giri + ((g + 1) % giri);
        indici.push(a, c, b, b, c, d);
      }
    // chiusura alle due estremità
    for (const [r, verso] of [
      [0, -1],
      [anelli - 1, 1],
    ] as const) {
      const [x, zc, , , giu] = fitte[r];
      const centro = pos.length / 3;
      pos.push(x + verso * 0.004, Y + giu, zc);
      col.push(...(opzioni.stoffa?.(x) ? stoffaColore : pelleColore).toArray());
      for (let g = 0; g < giri; g++) {
        const a = r * giri + g;
        const b = r * giri + ((g + 1) % giri);
        if (verso < 0) indici.push(centro, a, b);
        else indici.push(centro, b, a);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(indici);
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, pelle);
    m.castShadow = m.receiveShadow = true;
    corpo.add(m);
    parti.push(m);
    return m;
  }
  const gauss = (d: number, s: number) => Math.exp(-((d / s) ** 2));

  // busto dalla base del collo ai glutei: spalle larghe, vita, bacino; solco della colonna,
  // scapole, muscoli lombari e glutei in rilievo
  segmento(
    [
      [-0.88, 0, 0.05, 0.045, 0.045],
      [-0.82, 0, 0.075, 0.055, 0.055],
      [-0.77, 0, 0.17, 0.075, 0.07],
      [-0.71, 0, 0.215, 0.09, 0.08],
      [-0.62, 0, 0.205, 0.1, 0.09],
      [-0.5, 0, 0.18, 0.095, 0.088],
      [-0.4, 0, 0.152, 0.08, 0.08],
      [-0.3, 0, 0.148, 0.078, 0.08],
      [-0.2, 0, 0.165, 0.088, 0.085],
      [-0.1, 0, 0.175, 0.105, 0.085],
      [0.0, 0, 0.168, 0.1, 0.08],
      [0.07, 0, 0.13, 0.07, 0.07],
    ],
    {
      passi: 9,
      giri: 56,
      stoffa: (x) => x > -0.19,
      rilievo: (x, z) => {
        const az = Math.abs(z);
        const schiena = x > -0.8 && x < -0.12 ? 1 : 0;
        return (
          -0.009 * gauss(z, 0.016) * schiena + // colonna
          0.013 * gauss(x + 0.62, 0.075) * gauss(az - 0.09, 0.055) + // scapole
          0.008 * gauss(x + 0.33, 0.11) * gauss(az - 0.045, 0.028) + // lombari
          0.01 * gauss(x + 0.06, 0.06) * gauss(az - 0.07, 0.05) - // glutei
          0.012 * gauss(z, 0.01) * (x > -0.13 ? 1 : 0) // solco dei glutei
        );
      },
    },
  );
  // testa appoggiata a faccia in giù, con i capelli
  const testa = new THREE.Mesh(new THREE.SphereGeometry(0.095, 40, 24), new THREE.MeshStandardMaterial({ color: PELLE, roughness: 0.6 }));
  testa.position.set(-0.96, Y + 0.1, 0);
  testa.scale.set(1.12, 0.92, 0.84);
  const capelli = new THREE.Mesh(
    new THREE.SphereGeometry(0.098, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.56),
    new THREE.MeshStandardMaterial({ color: 0x3b2a20, roughness: 0.85 }),
  );
  capelli.position.copy(testa.position).add(v(-0.004, 0.004, 0));
  capelli.scale.copy(testa.scale);
  capelli.rotation.z = 0.35;
  for (const m of [testa, capelli]) {
    m.castShadow = m.receiveShadow = true;
    corpo.add(m);
    parti.push(m);
  }
  // braccia lungo i fianchi, mani appoggiate
  for (const lato of [-1, 1]) {
    segmento(
      [
        [-0.76, 0.205 * lato, 0.055, 0.052, 0.052],
        [-0.64, 0.255 * lato, 0.048, 0.046, 0.044],
        [-0.5, 0.275 * lato, 0.04, 0.04, 0.038],
        [-0.43, 0.285 * lato, 0.036, 0.034, 0.032],
        [-0.32, 0.295 * lato, 0.037, 0.034, 0.032],
        [-0.18, 0.305 * lato, 0.026, 0.022, 0.02],
        [-0.15, 0.307 * lato, 0.024, 0.02, 0.018],
      ],
      { passi: 6, giri: 24 },
    );
    const mano = new THREE.Mesh(new THREE.SphereGeometry(0.045, 24, 14), new THREE.MeshStandardMaterial({ color: PELLE, roughness: 0.6 }));
    mano.position.set(-0.09, Y + 0.02, 0.31 * lato);
    mano.scale.set(1.45, 0.42, 0.85);
    mano.castShadow = true;
    corpo.add(mano);
    parti.push(mano);
  }
  // gambe: cosce nei pantaloncini, ginocchia, polpacci, caviglie; piedi a punta in giù
  for (const lato of [-1, 1]) {
    segmento(
      [
        [-0.04, 0.085 * lato, 0.085, 0.07, 0.065],
        [0.12, 0.095 * lato, 0.082, 0.072, 0.065],
        [0.3, 0.1 * lato, 0.066, 0.06, 0.055],
        [0.44, 0.1 * lato, 0.052, 0.05, 0.048],
        [0.56, 0.1 * lato, 0.056, 0.06, 0.046],
        [0.74, 0.1 * lato, 0.04, 0.04, 0.036],
        [0.86, 0.1 * lato, 0.029, 0.03, 0.027],
        [0.9, 0.1 * lato, 0.028, 0.03, 0.026],
      ],
      { passi: 7, giri: 28, stoffa: (x) => x < 0.17 },
    );
    const piede = new THREE.Mesh(new THREE.CapsuleGeometry(0.03, 0.12, 6, 16), new THREE.MeshStandardMaterial({ color: PELLE, roughness: 0.6 }));
    piede.position.set(0.935, Y + 0.075, 0.1 * lato);
    piede.rotation.z = -0.35;
    piede.scale.set(1, 1, 0.85);
    piede.castShadow = true;
    corpo.add(piede);
    parti.push(piede);
  }

  // piastra di ritorno adesiva (come nella foto): bordo beige, due lamine di alluminio, cavo
  const trPiastra = trama(256, 380, (g) => {
    g.fillStyle = '#e9d9bd';
    g.beginPath();
    g.roundRect(4, 4, 248, 300, 24);
    g.fill();
    const lamina = g.createLinearGradient(0, 0, 256, 380);
    lamina.addColorStop(0, '#c9cdd2');
    lamina.addColorStop(0.5, '#eef0f2');
    lamina.addColorStop(1, '#aeb4ba');
    g.fillStyle = lamina;
    g.beginPath();
    g.roundRect(26, 24, 96, 262, 14);
    g.roundRect(134, 24, 96, 262, 14);
    g.fill();
    g.fillStyle = '#d23b2f';
    g.fillRect(14, 206, 228, 7);
    g.fillRect(14, 226, 228, 7);
    g.fillStyle = '#e9d9bd';
    g.fillRect(108, 300, 40, 76);
  });
  const piastra = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.3), new THREE.MeshStandardMaterial({ map: trPiastra, transparent: true, roughness: 0.6 }));
  piastra.rotation.x = -Math.PI / 2;
  piastra.rotation.z = Math.PI / 2;
  piastra.position.set(-0.4, Y + 0.002, 0.24);
  piastra.receiveShadow = true;
  scena.add(piastra);
  const materialeCavo = new THREE.MeshStandardMaterial({ color: 0x2a2d33, roughness: 0.45 });
  const cavoPiastra = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(-0.4, Y + 0.004, 0.39), v(-0.42, Y + 0.01, 0.44), v(-0.6, 0.55, 0.62), v(-0.95, 0.76, 0.78)]), 40, 0.004, 6),
    materialeCavo,
  );
  scena.add(cavoPiastra);

  // ——— la BACK4 sul suo carrello (dalle foto), accanto al lettino dalla parte del terapista ———
  const macchina = new THREE.Group();
  macchina.position.set(-1.05, 0, 0.78);
  macchina.rotation.y = 0.35;
  scena.add(macchina);
  const alluminio = new THREE.MeshStandardMaterial({ color: 0xd6d9dd, metalness: 0.75, roughness: 0.32 });
  const bianco = new THREE.MeshStandardMaterial({ color: 0xf3f4f5, roughness: 0.32 });
  const grigio = new THREE.MeshStandardMaterial({ color: 0xb9bdc2, roughness: 0.45, metalness: 0.2 });
  const nero = new THREE.MeshStandardMaterial({ color: 0x1d1f23, roughness: 0.5 });
  const aggiungi = (m: THREE.Mesh, x: number, y: number, z: number, padre: THREE.Object3D = macchina) => {
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    padre.add(m);
    return m;
  };
  // mobiletto bianco a tre cassetti
  aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.44, 0.6, 0.4, 4, 0.025), bianco), 0, 0.41, 0);
  for (const [i, y] of [0.6, 0.43, 0.26].entries()) {
    aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.4, 0.15, 0.02, 3, 0.006), bianco), 0, y, 0.2);
    // maniglia grigia a "V" come sui cassetti veri
    const maniglia = aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.16, 0.022, 0.03, 2, 0.008), grigio), 0, y + 0.035, 0.212);
    maniglia.scale.x = 1 - i * 0.05;
  }
  // zoccolo con la scritta WINBACK
  const scritta = trama(512, 64, (g) => {
    g.fillStyle = '#eceef0';
    g.fillRect(0, 0, 512, 64);
    g.fillStyle = '#9aa0a8';
    g.font = '600 40px Montserrat, Arial, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('WINBACK', 256, 34);
  });
  const zoccolo = aggiungi(new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.4), [bianco, bianco, bianco, bianco, new THREE.MeshStandardMaterial({ map: scritta, roughness: 0.4 }), bianco]), 0, 0.1, 0.005);
  zoccolo.castShadow = true;
  // ruote piroettanti
  for (const x of [-0.18, 0.18])
    for (const z of [-0.15, 0.15]) {
      aggiungi(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.04, 0.03), grigio), x, 0.055, z);
      const ruota = aggiungi(new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.022, 20), nero), x, 0.03, z + 0.015);
      ruota.rotation.z = Math.PI / 2;
    }
  // piano nero porta elettrodi, con gli elettrodi negli alloggi
  aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.42, 0.03, 0.36, 3, 0.01), nero), 0, 0.725, 0);
  const acciaio = new THREE.MeshStandardMaterial({ color: 0xcfd3d8, metalness: 0.95, roughness: 0.18 });
  const elettrodoNero = new THREE.MeshStandardMaterial({ color: 0x15161a, metalness: 0.3, roughness: 0.25 });
  [
    [-0.15, 0.13, 0.03, acciaio],
    [-0.075, 0.13, 0.025, elettrodoNero],
    [0.0, 0.13, 0.03, acciaio],
    [0.075, 0.13, 0.035, elettrodoNero],
    [0.15, 0.13, 0.02, acciaio],
  ].forEach(([x, z, r, mat]) => aggiungi(new THREE.Mesh(new THREE.CylinderGeometry(r as number, r as number, 0.01, 32), mat as THREE.Material), x as number, 0.742, z as number));
  // bracciale RET in acciaio con la placchetta nera, appoggiato sul piano
  const bracciale = new THREE.Group();
  const maglie = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 40), acciaio);
  maglie.scale.z = 1.6;
  const placchetta = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.035, 0.014, 2, 0.004), elettrodoNero);
  placchetta.position.set(0, 0.035, 0);
  bracciale.add(maglie, placchetta);
  bracciale.rotation.x = -Math.PI / 2;
  bracciale.position.set(0.15, 0.75, 0.05);
  macchina.add(bracciale);
  // montanti e corpo della BACK4: base bianca con le "ali", frontale in alluminio inclinato
  for (const x of [-0.17, 0.17]) aggiungi(new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.07, 0.3), grigio), x, 0.775, -0.03);
  aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.5, 0.13, 0.42, 4, 0.04), bianco), 0, 0.87, 0);
  for (const x of [-0.25, 0.25]) {
    const ala = aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.05, 0.1, 0.38, 3, 0.02), grigio), x, 0.88, -0.01);
    ala.rotation.z = x < 0 ? 0.25 : -0.25;
  }
  // colonna sul retro con il portamanipoli e il flacone di gel
  aggiungi(new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.62, 20), alluminio), 0, 1.24, -0.19);
  aggiungi(new THREE.Mesh(new RoundedBoxGeometry(0.46, 0.04, 0.09, 3, 0.015), grigio), 0, 1.53, -0.18);
  const profiloCoppa = [v(0, 0, 0), v(0.035, 0, 0), v(0.045, 0.02, 0), v(0.05, 0.075, 0), v(0.045, 0.078, 0), v(0.04, 0.025, 0)].map((p) => new THREE.Vector2(p.x, p.y));
  const coppe = [-0.2, 0.2].map((x) => {
    const coppa = aggiungi(new THREE.Mesh(new THREE.LatheGeometry(profiloCoppa, 28), new THREE.MeshStandardMaterial({ color: 0xa3a8ae, roughness: 0.5, side: THREE.DoubleSide })), x, 1.55, -0.16);
    return coppa;
  });
  const flacone = aggiungi(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.2, 28), bianco), 0, 1.65, -0.18);
  aggiungi(new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.016, 0.05, 12), bianco), 0, 0.125, 0, flacone);
  aggiungi(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.012, 0.014), bianco), 0.02, 0.15, 0, flacone);

  const pannello = new THREE.Group();
  pannello.position.set(0, 0.95, 0.02);
  pannello.rotation.x = -0.62; // inclinato verso il terapista
  macchina.add(pannello);
  const LARGHEZZA_PANNELLO = 0.44;
  const ALTEZZA_PANNELLO = LARGHEZZA_PANNELLO * (540 / 750);
  const coperchio = new THREE.Mesh(new RoundedBoxGeometry(LARGHEZZA_PANNELLO + 0.03, 0.03, ALTEZZA_PANNELLO + 0.03, 3, 0.012), alluminio);
  coperchio.rotation.x = Math.PI / 2;
  coperchio.position.z = -0.016;
  pannello.add(coperchio);
  // la foto vera del frontale (logo BACK4, cornice del display)
  const fotoFrontale = new THREE.TextureLoader().load('/uploads/prodotti/back4-schermo.webp');
  fotoFrontale.colorSpace = THREE.SRGBColorSpace;
  const frontale = new THREE.Mesh(new THREE.PlaneGeometry(LARGHEZZA_PANNELLO, ALTEZZA_PANNELLO), new THREE.MeshStandardMaterial({ map: fotoFrontale, roughness: 0.45, metalness: 0.15 }));
  frontale.position.z = 0.0002;
  pannello.add(frontale);
  // il logo "W" luminoso sotto il display
  const logoLuce = trama(128, 64, (g) => {
    g.clearRect(0, 0, 128, 64);
    g.strokeStyle = '#fff';
    g.lineWidth = 9;
    g.lineCap = 'round';
    g.beginPath();
    for (const x of [28, 52]) {
      g.moveTo(x, 12);
      g.lineTo(x + 14, 52);
    }
    g.moveTo(102, 12);
    g.lineTo(82, 32);
    g.lineTo(102, 52);
    g.stroke();
  });
  const logoMacchina = new THREE.Mesh(
    new THREE.PlaneGeometry(0.07, 0.035),
    new THREE.MeshBasicMaterial({ map: logoLuce, color: 0x9fb8ff, transparent: true, depthWrite: false }),
  );
  aggiungi(logoMacchina, 0, 0.82, 0.215);
  macchina.traverse((o) => ((o as THREE.Mesh).castShadow = true));

  // il display nella foto va dal 20,27% al 80% in larghezza e dal 31,1% al 86,3% in altezza
  const display = { larghezza: LARGHEZZA_PANNELLO * 0.5973, altezza: ALTEZZA_PANNELLO * 0.552 };
  const centroDisplay = new THREE.Vector3(LARGHEZZA_PANNELLO * (0.2027 + 0.5973 / 2 - 0.5), ALTEZZA_PANNELLO * (0.5 - (0.311 + 0.552 / 2)), 0.001);
  let schermoHtml: CSS3DObject | undefined;
  let segnaposto: HTMLElement | undefined;
  if (schermo) {
    segnaposto = document.createElement('div');
    segnaposto.className = 'schermo-segnaposto';
    segnaposto.textContent = 'Lo schermo è nella vista 3D qui sotto';
    schermo.before(segnaposto);
    const telaio = document.createElement('div');
    telaio.className = 'schermo-3d';
    telaio.style.width = `${SCHERMO_PX.larghezza}px`;
    telaio.style.height = `${SCHERMO_PX.altezza}px`;
    telaio.append(schermo);
    schermoHtml = new CSS3DObject(telaio);
    schermoHtml.scale.setScalar((display.larghezza * K) / SCHERMO_PX.larghezza);
    scenaHtml.add(schermoHtml);
  }
  // posizione nel mondo del display: serve allo schermo HTML e all'inquadratura "macchina"
  function aggiornaDisplay() {
    scena.updateMatrixWorld();
    const centro = pannello.localToWorld(centroDisplay.clone());
    const q = pannello.getWorldQuaternion(new THREE.Quaternion());
    const normale = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    if (schermoHtml) {
      schermoHtml.position.copy(centro).multiplyScalar(K);
      schermoHtml.quaternion.copy(q);
    }
    vistaMacchina.guarda.copy(centro);
    // distanza per far stare il display nella larghezza (telefono in verticale) o nell'altezza (orizzontale)
    vistaMacchina.pos.copy(centro).addScaledVector(normale, verticale ? 0.41 : 0.36);
    vistaMacchina.su.set(0, 1, 0);
  }
  aggiornaDisplay();

  // ——— manipoli TX (dalle foto): impugnatura curva in alluminio, logo luminoso, elettrodo avvitato ———
  // l'origine è sul piano dell'elettrodo; l'impugnatura sale e piega all'indietro (verso -x)
  const curvaManipolo = new THREE.QuadraticBezierCurve(new THREE.Vector2(0, 0.03), new THREE.Vector2(-0.01, 0.1), new THREE.Vector2(-0.15, 0.115));
  function creaManipolo() {
    const g = new THREE.Group();
    const SPESSORE = 0.024;
    const punti = curvaManipolo.getSpacedPoints(24);
    // "esterno" è il lato convesso della curva: la faccia larga che guarda il terapista
    const esterno: THREE.Vector2[] = [];
    const interno: THREE.Vector2[] = [];
    const normaleEsterna = (u: number) => {
      const t = curvaManipolo.getTangentAt(u);
      return new THREE.Vector2(t.y, -t.x);
    };
    punti.forEach((p, i) => {
      const n = normaleEsterna(i / 24);
      // l'impugnatura si assottiglia verso la coda
      const sp = SPESSORE * (1 - 0.3 * (i / 24));
      esterno.push(p.clone().addScaledVector(n, sp / 2));
      interno.push(p.clone().addScaledVector(n, -sp / 2));
    });
    const forma = new THREE.Shape([...esterno, ...[...interno].reverse()]);
    const impugnatura = new THREE.Mesh(
      new THREE.ExtrudeGeometry(forma, { depth: 0.036, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 4, curveSegments: 24 }),
      new THREE.MeshStandardMaterial({ color: 0xd4d7db, metalness: 0.85, roughness: 0.3 }),
    );
    impugnatura.position.z = -0.018;
    // innesto e testa porta-elettrodo
    const innesto = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.026, 0.024, 28), new THREE.MeshStandardMaterial({ color: 0xc6cacf, metalness: 0.9, roughness: 0.25 }));
    innesto.position.y = 0.022;
    const elettrodo = new THREE.Mesh(new THREE.CylinderGeometry(0.034, 0.034, 0.01, 40), elettrodoNero);
    elettrodo.position.y = 0.005;
    // la faccia larga in alto (verso il terapista) ha due strisce LED sui bordi e il logo luminoso
    const materialeLed = new THREE.MeshBasicMaterial({ color: 0x64748b });
    for (const z of [-0.0215, 0.0215]) {
      const bordo = new THREE.CatmullRomCurve3(
        esterno.slice(4, 23).map((p, i) => {
          const n = normaleEsterna((i + 4) / 24);
          return new THREE.Vector3(p.x + n.x * 0.0062, p.y + n.y * 0.0062, z);
        }),
      );
      g.add(new THREE.Mesh(new THREE.TubeGeometry(bordo, 30, 0.0024, 6), materialeLed));
    }
    const materialeLogo = new THREE.MeshBasicMaterial({ map: logoLuce, color: 0x64748b, transparent: true, depthWrite: false, side: THREE.DoubleSide });
    const logo = new THREE.Mesh(new THREE.PlaneGeometry(0.044, 0.022), materialeLogo);
    const tLogo = curvaManipolo.getTangentAt(0.72);
    const pLogo = esterno[Math.round(0.72 * 24)];
    const normaleLogo = new THREE.Vector3(tLogo.y, -tLogo.x, 0);
    logo.position.set(pLogo.x, pLogo.y, 0).addScaledVector(normaleLogo, 0.0068);
    // il piano del logo giace sulla faccia: asse x lungo l'impugnatura, normale verso fuori
    const asseX = new THREE.Vector3(-tLogo.x, -tLogo.y, 0);
    logo.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(asseX, normaleLogo.clone().cross(asseX), normaleLogo));
    g.add(logo);
    g.add(impugnatura, innesto, elettrodo);
    g.traverse((o) => ((o as THREE.Mesh).castShadow = true));
    // punto della coda da cui esce il cavo
    const coda = punti[punti.length - 1];
    return { gruppo: g, elettrodo, materialeLed, materialeLogo, coda: new THREE.Vector3(coda.x - 0.008, coda.y, 0) };
  }
  const manipolo = creaManipolo();
  const tx = manipolo.gruppo;
  scena.add(tx);
  // il secondo manipolo riposa nel portamanipoli in alto, con l'elettrodo in acciaio (RET)
  const riposo = creaManipolo();
  riposo.elettrodo.material = acciaio;
  riposo.gruppo.position.set(0, 0.07, 0);
  riposo.gruppo.rotation.set(Math.PI, 0, -0.25);
  coppe[0].add(riposo.gruppo);
  // cavo del manipolo: dalla coda fino alla presa sul fianco della macchina, ricalcolato quando si muove
  const presa = macchina.localToWorld(v(0.22, 0.86, 0.12));
  let cavoTx: THREE.Mesh | undefined;
  const ultimaCoda = new THREE.Vector3(999, 0, 0);
  function aggiornaCavo() {
    const coda = tx.localToWorld(manipolo.coda.clone());
    if (coda.distanceTo(ultimaCoda) < 0.002) return;
    ultimaCoda.copy(coda);
    const uscita = tx.localToWorld(manipolo.coda.clone().add(v(-0.06, 0.02, 0)));
    const meta = coda.clone().lerp(presa, 0.5);
    // il cavo pende per il suo peso
    meta.y = Math.min(coda.y, presa.y) - 0.18;
    const curva = new THREE.CatmullRomCurve3([coda, uscita, meta, presa.clone().add(v(0.04, -0.05, 0.04)), presa]);
    cavoTx?.geometry.dispose();
    if (!cavoTx) {
      cavoTx = new THREE.Mesh(new THREE.BufferGeometry(), materialeCavo);
      cavoTx.castShadow = true;
      scena.add(cavoTx);
    }
    cavoTx.geometry = new THREE.TubeGeometry(curva, 48, 0.0045, 6);
  }

  // impulsi delle stimolazioni intorno al manipolo
  const impulso = new THREE.Mesh(
    new THREE.RingGeometry(0.055, 0.07, 40),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  scena.add(impulso);

  // ——— calore: macchie luminose sulla pelle ———
  const tramaCalore = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.45, 'rgba(255,255,255,0.55)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    return new THREE.CanvasTexture(c);
  })();
  const macchie = new THREE.InstancedMesh(
    new THREE.CircleGeometry(1, 32),
    new THREE.MeshBasicMaterial({ map: tramaCalore, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }),
    MASSIMO_PUNTI,
  );
  macchie.count = 0;
  // le macchie sono sparse sul corpo: niente esclusione automatica dal disegno (calcolata a scena vuota)
  macchie.frustumCulled = false;
  macchie.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(MASSIMO_PUNTI * 3), 3);
  scena.add(macchie);
  interface PuntoCalore {
    pos: THREE.Vector3;
    normale: THREE.Vector3;
    calore: number;
    colore: THREE.Color;
    raggio: number;
  }
  const punti: PuntoCalore[] = [];

  // ——— testo sopra la scena ———
  const hud = document.createElement('div');
  hud.className = 'hud3d';
  hud.innerHTML = `
    <div class="hud3d__stato" data-hud-stato></div>
    <div class="hud3d__comandi">
      <button type="button" data-hud-avvia>▶ Avvia la seduta</button>
      <button type="button" data-hud-macchina>🖥 Usa lo schermo</button>
      <button type="button" data-hud-vista>Vista di lato</button>
      <button type="button" data-hud-pulisci>Azzera calore</button>
      <button type="button" data-hud-intero aria-label="Schermo intero">⤢</button>
    </div>
    <div class="hud3d__avviso" data-hud-avviso hidden>⚠ Muovi il manipolo: fermo nello stesso punto concentra troppo calore</div>
    <div class="hud3d__aiuto" data-hud-aiuto>Trascina il manipolo sulla schiena</div>`;
  contenitore.append(hud);
  const $ = (s: string) => hud.querySelector<HTMLElement>(s)!;

  let stato: StatoSeduta = { inCorso: false, correnti: [] };
  const suStato = (e: Event) => (stato = (e as CustomEvent<StatoSeduta>).detail);
  document.addEventListener('back4:stato', suStato);
  $('[data-hud-avvia]').addEventListener('click', () =>
    document.dispatchEvent(new CustomEvent('back4:comando', { detail: { azione: stato.inCorso ? 'pausa' : 'avvio-rapido' } })),
  );
  function scegliVista(nuova: typeof vista) {
    vista = nuova;
    $('[data-hud-vista]').textContent = vista === 'lato' ? 'Vista dall’alto' : 'Vista di lato';
    $('[data-hud-macchina]').textContent = vista === 'macchina' ? '↩ Torna al paziente' : '🖥 Usa lo schermo';
    contenitore.classList.toggle('scena3d--macchina', vista === 'macchina');
  }
  $('[data-hud-vista]').addEventListener('click', () => scegliVista(vista === 'lato' ? 'alto' : 'lato'));
  $('[data-hud-macchina]').addEventListener('click', () => scegliVista(vista === 'macchina' ? 'alto' : 'macchina'));
  $('[data-hud-intero]').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await contenitore.requestFullscreen();
    } catch {
      contenitore.classList.toggle('scena3d--grande');
    }
  });
  $('[data-hud-pulisci]').addEventListener('click', () => (punti.length = 0));

  // ——— puntatore: il manipolo segue il dito o il mouse sul corpo ———
  const raggio = new THREE.Raycaster();
  const puntatore = new THREE.Vector2();
  const bersaglio = { pos: v(-0.45, Y + 0.17, 0.0), normale: v(0, 1, 0), sulCorpo: true };
  let trascinando = false;
  let ultimoMovimento = performance.now();
  const canvas = renderer.domElement;
  canvas.style.touchAction = 'none';

  function aggiornaPuntatore(e: PointerEvent) {
    const r = canvas.getBoundingClientRect();
    puntatore.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    raggio.setFromCamera(puntatore, camera);
    const [colpo] = raggio.intersectObjects(parti, false);
    if (colpo?.face) {
      const nuova = colpo.point.clone();
      if (nuova.distanceTo(bersaglio.pos) > 0.004) ultimoMovimento = performance.now();
      bersaglio.pos.copy(nuova);
      bersaglio.normale.copy(colpo.face.normal).transformDirection(colpo.object.matrixWorld);
      bersaglio.sulCorpo = true;
      $('[data-hud-aiuto]').hidden = true;
    } else {
      // fuori dal corpo il manipolo resta sollevato sopra il lettino
      const p = raggio.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(Y + 0.25)), new THREE.Vector3());
      if (p) bersaglio.pos.copy(p);
      bersaglio.normale.set(0, 1, 0);
      bersaglio.sulCorpo = false;
    }
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (vista === 'macchina') return;
    trascinando = true;
    canvas.setPointerCapture(e.pointerId);
    aggiornaPuntatore(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    // col mouse il manipolo segue anche senza tenere premuto; col dito solo trascinando
    if (vista !== 'macchina' && (trascinando || e.pointerType === 'mouse')) aggiornaPuntatore(e);
  });
  const lascia = () => (trascinando = false);
  canvas.addEventListener('pointerup', lascia);
  canvas.addEventListener('pointercancel', lascia);

  // ——— ridimensionamento ———
  function dimensiona() {
    const { width, height } = contenitore.getBoundingClientRect();
    renderer.setSize(width, height, false);
    css.setSize(width, height);
    camera.aspect = width / height;
    verticale = width / height < 1;
    camera.fov = verticale ? 50 : 38;
    camera.updateProjectionMatrix();
    aggiornaDisplay();
  }
  const osservaDimensioni = new ResizeObserver(dimensiona);
  osservaDimensioni.observe(contenitore);
  dimensiona();

  // ——— animazione (solo quando la scena è visibile) ———
  let visibile = true;
  const osservaVisibile = new IntersectionObserver(([v]) => (visibile = v.isIntersecting));
  osservaVisibile.observe(contenitore);

  const posTx = bersaglio.pos.clone();
  const normTx = new THREE.Vector3(0, 1, 0);
  const matrice = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const su = new THREE.Vector3(0, 1, 0);
  // impugnatura rivolta verso il terapista e un po' verso la testa: dall'alto si vede tutta
  const versoTerapista = new THREE.Quaternion().setFromAxisAngle(su, 0.64);
  const colore = new THREE.Color();
  const spento = new THREE.Color(0x64748b);
  let tempoImpulso = 0;
  let ultimo = performance.now();

  function aggiungiCalore(dt: number) {
    const tecar = stato.inCorso ? stato.correnti.filter((c) => c.tipo === 'tecar') : [];
    if (!tecar.length || !bersaglio.sulCorpo) return;
    for (const c of tecar) {
      const forza = c.intensita / 100;
      // CET: macchia più ampia e superficiale; RET: più piccola e concentrata
      const ampiezza = c.id === 'ret' ? 0.05 : c.id === 'mix' ? 0.075 : 0.065;
      let vicino = punti.find((p) => p.pos.distanceTo(posTx) < ampiezza * 0.5 && p.colore.getHexString() === new THREE.Color(c.colore).getHexString());
      if (!vicino) {
        if (punti.length >= MASSIMO_PUNTI) punti.shift();
        vicino = { pos: posTx.clone(), normale: normTx.clone(), calore: 0, colore: new THREE.Color(c.colore), raggio: ampiezza };
        punti.push(vicino);
      }
      vicino.calore = Math.min(1.4, vicino.calore + dt * forza * 0.9);
    }
  }

  function disegnaCalore(dt: number) {
    for (let i = punti.length - 1; i >= 0; i--) {
      // il calore si disperde piano
      punti[i].calore -= dt * 0.025;
      if (punti[i].calore <= 0) punti.splice(i, 1);
    }
    macchie.count = punti.length;
    punti.forEach((p, i) => {
      q.setFromUnitVectors(new THREE.Vector3(0, 0, 1), p.normale);
      const s = p.raggio * (0.8 + Math.min(1, p.calore) * 0.7);
      matrice.compose(p.pos.clone().addScaledVector(p.normale, 0.003), q, new THREE.Vector3(s, s, s));
      macchie.setMatrixAt(i, matrice);
      // dal colore della corrente verso il rosso-bianco man mano che si scalda
      colore.copy(p.colore).lerp(new THREE.Color(0xff3b1f), Math.min(1, p.calore) * 0.5).multiplyScalar(Math.min(1, p.calore) * 0.9);
      macchie.setColorAt(i, colore);
    });
    macchie.instanceMatrix.needsUpdate = true;
    if (macchie.instanceColor) macchie.instanceColor.needsUpdate = true;
  }

  function ciclo(adesso: number) {
    const dt = Math.min(0.1, (adesso - ultimo) / 1000);
    ultimo = adesso;
    if (!visibile) return void requestAnimationFrame(ciclo);

    // camera morbida verso l'inquadratura scelta
    const quadro = inquadratura();
    camera.position.lerp(quadro.pos, Math.min(1, dt * 3));
    guardaAttuale.lerp(quadro.guarda, Math.min(1, dt * 3));
    camera.up.lerp(quadro.su, Math.min(1, dt * 3)).normalize();
    camera.lookAt(guardaAttuale);

    // il manipolo insegue il puntatore e si inclina seguendo la curva del corpo
    posTx.lerp(bersaglio.pos, Math.min(1, dt * 18));
    normTx.lerp(bersaglio.normale, Math.min(1, dt * 12)).normalize();
    tx.position.copy(posTx);
    // l'impugnatura punta verso il terapista (lato del lettino vicino alla macchina)
    tx.quaternion.setFromUnitVectors(su, normTx).multiply(versoTerapista);
    tx.updateMatrixWorld();
    aggiornaCavo();

    const tecar = stato.inCorso ? stato.correnti.filter((c) => c.tipo === 'tecar') : [];
    const stimolazioni = stato.inCorso ? stato.correnti.filter((c) => c.tipo === 'stimolazione') : [];
    const principale = tecar[0] ?? stimolazioni[0];
    // LED del manipolo del colore della corrente (arancio CET, blu RET...); elettrodo nero per CET, acciaio per RET
    const luce = principale ? colore.set(principale.colore).multiplyScalar(1 + (principale.intensita / 100) * 0.6) : spento;
    manipolo.materialeLed.color.copy(luce);
    manipolo.materialeLogo.color.copy(luce);
    if (tecar[0]) manipolo.elettrodo.material = tecar[0].id === 'ret' ? acciaio : elettrodoNero;

    aggiungiCalore(dt);
    disegnaCalore(dt);

    // impulsi della stimolazione: più veloci con la frequenza più alta
    const stim = stimolazioni[0];
    const materialeImpulso = impulso.material as THREE.MeshBasicMaterial;
    if (stim && bersaglio.sulCorpo) {
      const hz = parseFloat(stim.frequenza ?? '5') || 5;
      tempoImpulso += dt * Math.min(4, 0.6 + Math.log2(hz + 1) * 0.5);
      const f = tempoImpulso % 1;
      impulso.position.copy(posTx).addScaledVector(normTx, 0.004);
      impulso.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), normTx);
      impulso.scale.setScalar(1 + f * 2.2);
      materialeImpulso.color.set(stim.colore);
      materialeImpulso.opacity = (1 - f) * (0.3 + (stim.intensita / 100) * 0.6);
    } else materialeImpulso.opacity = 0;

    // testi
    const fermo = stato.inCorso && tecar.length > 0 && bersaglio.sulCorpo && adesso - ultimoMovimento > 2500;
    const caloreQui = punti.find((p) => p.pos.distanceTo(posTx) < 0.04)?.calore ?? 0;
    $('[data-hud-avviso]').hidden = !(fermo && caloreQui > 0.8);
    $('[data-hud-stato]').textContent = stato.inCorso
      ? stato.correnti.length
        ? `In erogazione: ${stato.correnti.map((c) => `${c.nome} ${c.intensita}%`).join(' · ')}`
        : 'Seduta in corso'
      : 'Seduta ferma: premi ▶ Avvia';
    $('[data-hud-avvia]').textContent = stato.inCorso ? '❚❚ Pausa' : '▶ Avvia la seduta';

    renderer.render(scena, camera);
    cameraHtml.fov = camera.fov;
    cameraHtml.aspect = camera.aspect;
    cameraHtml.near = camera.near * K;
    cameraHtml.far = camera.far * K;
    cameraHtml.updateProjectionMatrix();
    cameraHtml.position.copy(camera.position).multiplyScalar(K);
    cameraHtml.quaternion.copy(camera.quaternion);
    css.render(scenaHtml, cameraHtml);
    requestAnimationFrame(ciclo);
  }
  requestAnimationFrame(ciclo);

  return {
    distruggi() {
      document.removeEventListener('back4:stato', suStato);
      osservaDimensioni.disconnect();
      osservaVisibile.disconnect();
      ambiente.dispose();
      pmrem.dispose();
      renderer.dispose();
      // lo schermo torna al suo posto nella foto del dispositivo
      if (schermo && segnaposto) {
        segnaposto.replaceWith(schermo);
      }
      contenitore.replaceChildren();
    },
  };
}
