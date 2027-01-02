/**
 * Mette ogni modello 3D accanto alla foto del suo prodotto, dalla stessa angolazione, e dà un voto.
 * Uso: node scripts/confronta-modelli.mjs <cartella d'uscita> [id ...]     (serve Playwright)
 * Voto = metà sagoma (quanto coincidono i contorni), metà colori. L'angolazione è quella che somiglia di più alla foto.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const [fuori, ...chiesti] = process.argv.slice(2);
if (!fuori) throw new Error("Indica la cartella d'uscita");
mkdirSync(fuori, { recursive: true });
const radice = join(import.meta.dirname, '..');
const ids = readdirSync(join(radice, 'public/modelli')).map((f) => f.replace('.glb', '')).filter((i) => (chiesti.length ? chiesti.includes(i) : true) && existsSync(join(radice, `public/uploads/studio/${i}.webp`)));
const TIPI = { js: 'text/javascript', glb: 'model/gltf-binary', webp: 'image/webp' };

const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const apri = async () => {
  const p = await b.newPage();
  p.on('pageerror', (e) => console.error(e.message));
  await p.route('http://banco/**', (r) => {
    const u = new URL(r.request().url()).pathname;
    if (u === '/') return r.fulfill({ contentType: 'text/html', body: `<script type="importmap">{"imports":{"three":"/node_modules/three/build/three.module.js","three/":"/node_modules/three/"}}</script><script type="module" src="/pagina.js"></script>` });
    if (u === '/pagina.js') return r.fulfill({ contentType: TIPI.js, body: `(${pagina})(await import('three'), await import('three/examples/jsm/loaders/GLTFLoader.js'), await import('three/examples/jsm/environments/RoomEnvironment.js'))` });
    const f = join(radice, u.startsWith('/node_modules') ? u : `public${u}`);
    return existsSync(f) ? r.fulfill({ contentType: TIPI[f.split('.').pop()] ?? 'application/octet-stream', body: readFileSync(f) }) : r.fulfill({ status: 404 });
  });
  await p.goto('http://banco/');
  await p.waitForFunction(() => window.confronta);
  return p;
};

function pagina(T, { GLTFLoader }, { RoomEnvironment }) {
  const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  r.toneMapping = T.NeutralToneMapping;
  const s = new T.Scene();
  s.environment = new T.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture;
  // la stessa luce della pagina (src/lib/studio3d.ts)
  s.environmentIntensity = 0.5;
  const sole = new T.DirectionalLight('#fffaf2', 1.05);
  s.add(sole, new T.HemisphereLight('#ffffff', '#d6ccbd', 1.35));
  const c = new T.PerspectiveCamera(22, 1, 0.01, 100);
  const N = 72;
  // ritaglia l'oggetto e lo porta su N×N: colore e sagoma
  const ritaglia = (img, w, h) => {
    const k = document.createElement('canvas'); k.width = w; k.height = h;
    const x = k.getContext('2d', { willReadFrequently: true }); x.drawImage(img, 0, 0, w, h);
    const d = x.getImageData(0, 0, w, h).data;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    for (let i = 0; i < w * h; i++) if (d[i * 4 + 3] > 100) { const u = i % w, v = (i - u) / w; x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v); }
    const [l, a] = [x1 - x0 + 1, y1 - y0 + 1];
    const q = document.createElement('canvas'); q.width = q.height = N;
    const z = q.getContext('2d', { willReadFrequently: true }); const f = N / Math.max(l, a);
    z.drawImage(k, x0, y0, l, a, (N - l * f) / 2, (N - a * f) / 2, l * f, a * f);
    return { px: z.getImageData(0, 0, N, N).data, tela: k, box: [x0, y0, l, a] };
  };
  const scarto = (p, q) => {
    let [e, o, col] = [0, 0, 0];
    for (let i = 0; i < N * N * 4; i += 4) {
      const [u, v] = [p[i + 3] > 100, q[i + 3] > 100];
      if (u || v) o++;
      if (u && v) { e++; col += Math.min(1, (Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2])) / 300); }
    }
    return { sagoma: e / o, colori: e ? 1 - col / e : 0 };
  };
  window.confronta = async (id) => {
    const foto = new Image(); foto.src = `/uploads/studio/${id}.webp`; await foto.decode();
    const vera = ritaglia(foto, foto.naturalWidth, foto.naturalHeight);
    const { scene: m } = await new GLTFLoader().loadAsync(`/modelli/${id}.glb`);
    s.add(m);
    const box = new T.Box3().setFromObject(m); const centro = box.getCenter(new T.Vector3()); const raggio = box.getSize(new T.Vector3()).length() / 2;
    const scatta = (giro, su, lato) => {
      r.setSize(lato, lato, false);
      const d = (raggio / Math.sin((11 * Math.PI) / 180)) * 1.02; const [g, e] = [(giro * Math.PI) / 180, (su * Math.PI) / 180];
      c.position.set(centro.x + d * Math.sin(g) * Math.cos(e), centro.y + d * Math.sin(e), centro.z + d * Math.cos(g) * Math.cos(e)); c.lookAt(centro);
      sole.position.copy(c.position).add(new T.Vector3(1, 3, 0)); sole.target.position.copy(centro); sole.target.updateMatrixWorld();
      r.render(s, c);
      return ritaglia(r.domElement, lato, lato);
    };
    let meglio = { voto: -1 };
    for (let giro = -60; giro <= 60; giro += 10) for (const su of [3, 12, 22, 34]) {
      const x = scarto(vera.px, scatta(giro, su, 128).px); const voto = (x.sagoma + x.colori) / 2;
      if (voto > meglio.voto) meglio = { voto, ...x, giro, su };
    }
    const tela = document.createElement('canvas'); tela.width = 800; tela.height = 400; const z = tela.getContext('2d'); z.fillStyle = '#f4f6f9'; z.fillRect(0, 0, 800, 400);
    [vera, scatta(meglio.giro, meglio.su, 900)].forEach(({ tela: t, box: [x, y, l, a] }, i) => { const f = 370 / Math.max(l, a); z.imageSmoothingQuality = 'high'; z.drawImage(t, x, y, l, a, i * 400 + (400 - l * f) / 2, (400 - a * f) / 2, l * f, a * f); });
    s.remove(m);
    return { id, ...meglio, img: tela.toDataURL('image/jpeg', 0.88) };
  };
}

const coda = [...ids];
const esiti = [];
await Promise.all(Array.from({ length: 3 }, async () => {
  const p = await apri();
  while (coda.length) esiti.push(await p.evaluate((i) => window.confronta(i), coda.shift()));
}));
esiti.sort((x, y) => x.voto - y.voto);
for (const e of esiti) console.log(e.voto.toFixed(3), 'sagoma', e.sagoma.toFixed(2), 'colori', e.colori.toFixed(2), `giro ${e.giro} su ${e.su}`, e.id);
console.log('MEDIA', (esiti.reduce((t, e) => t + e.voto, 0) / esiti.length).toFixed(3), `${esiti.length} modelli`);
const p = await b.newPage({ viewport: { width: 1640, height: 1000 } });
for (let i = 0; i < esiti.length; i += 20) {
  await p.setContent(`<body style="margin:0;font:14px sans-serif;display:grid;grid-template-columns:repeat(4,1fr);gap:4px">${esiti.slice(i, i + 20).map((e) => `<div><img src="${e.img}" style="width:100%;display:block">${e.voto.toFixed(2)} ${e.id}</div>`).join('')}`);
  await p.screenshot({ path: join(fuori, `foglio-${i / 20 + 1}.png`), fullPage: true });
}
writeFileSync(join(fuori, 'voti.json'), JSON.stringify(esiti.map(({ img, ...e }) => e), null, 1));
await b.close();
