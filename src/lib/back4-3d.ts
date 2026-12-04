/**
 * Demo 3D della BACK4: il terapista vede dall'alto il paziente prono sul lettino e muove il
 * manipolo TX sulla schiena. Il calore cresce dove passa, con colore e intensità delle correnti
 * TECAR in erogazione sullo schermo del simulatore (evento "back4:stato"); le stimolazioni
 * (Hi-TENS, Hi-EMS) si vedono come impulsi intorno al manipolo.
 * Il manichino è disegnato con forme semplici: si potrà sostituire con un modello realistico (.glb).
 */
import * as THREE from 'three';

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

const PELLE = 0xd9c2ad;
const PANTALONCINI = 0x1b3557;
const LETTINO = 0x24466f;
const MASSIMO_PUNTI = 160;

export function avvia3D(contenitore: HTMLElement) {
  // ——— motore ———
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  contenitore.append(renderer.domElement);

  const scena = new THREE.Scene();
  scena.background = new THREE.Color(0xe9edf2);
  scena.fog = new THREE.Fog(0xe9edf2, 6, 12);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.05, 50);
  // due inquadrature: dall'alto come il terapista, oppure di lato
  // in orizzontale il paziente è disteso sullo schermo; sul telefono in verticale, con la testa in alto
  const VISTE = {
    alto: { pos: new THREE.Vector3(-0.12, 2.45, 1.1), guarda: new THREE.Vector3(-0.15, 0.78, 0.02), su: new THREE.Vector3(0, 1, 0) },
    lato: { pos: new THREE.Vector3(-2.1, 1.65, 1.9), guarda: new THREE.Vector3(-0.2, 0.8, 0), su: new THREE.Vector3(0, 1, 0) },
    altoVerticale: { pos: new THREE.Vector3(-0.08, 3.05, 0.02), guarda: new THREE.Vector3(-0.08, 0.78, 0), su: new THREE.Vector3(-1, 0, 0) },
    latoVerticale: { pos: new THREE.Vector3(-2.3, 2.1, 1.2), guarda: new THREE.Vector3(-0.3, 0.8, 0), su: new THREE.Vector3(0, 1, 0) },
  };
  let vista: 'alto' | 'lato' = 'alto';
  let verticale = false;
  const inquadratura = () => VISTE[verticale ? (`${vista}Verticale` as const) : vista];
  const guardaAttuale = VISTE.alto.guarda.clone();
  camera.position.copy(VISTE.alto.pos);
  camera.lookAt(guardaAttuale);

  scena.add(new THREE.HemisphereLight(0xffffff, 0x9aa7b8, 1.3));
  const sole = new THREE.DirectionalLight(0xffffff, 1.6);
  sole.position.set(1.5, 4, 2);
  sole.castShadow = true;
  sole.shadow.mapSize.set(1024, 1024);
  sole.shadow.camera.left = -2;
  sole.shadow.camera.right = 2;
  sole.shadow.camera.top = 2;
  sole.shadow.camera.bottom = -2;
  sole.shadow.radius = 4;
  scena.add(sole);

  // ——— stanza e lettino ———
  const pavimento = new THREE.Mesh(new THREE.PlaneGeometry(20, 20), new THREE.MeshStandardMaterial({ color: 0xd5dbe3, roughness: 0.95 }));
  pavimento.rotation.x = -Math.PI / 2;
  pavimento.receiveShadow = true;
  scena.add(pavimento);

  const materialeLettino = new THREE.MeshStandardMaterial({ color: LETTINO, roughness: 0.55 });
  const materialeMetallo = new THREE.MeshStandardMaterial({ color: 0xc9ced4, metalness: 0.7, roughness: 0.3 });
  const piano = new THREE.Mesh(new THREE.BoxGeometry(2.05, 0.1, 0.72), materialeLettino);
  piano.position.set(-0.05, 0.7, 0);
  piano.castShadow = piano.receiveShadow = true;
  scena.add(piano);
  for (const x of [-0.95, 0.85])
    for (const z of [-0.28, 0.28]) {
      const gamba = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.65), materialeMetallo);
      gamba.position.set(x, 0.33, z);
      gamba.castShadow = true;
      scena.add(gamba);
    }

  // ——— paziente prono (manichino) ———
  const pelle = new THREE.MeshStandardMaterial({ color: PELLE, roughness: 0.62 });
  const stoffa = new THREE.MeshStandardMaterial({ color: PANTALONCINI, roughness: 0.85 });
  const corpo = new THREE.Group();
  scena.add(corpo);
  const parti: THREE.Mesh[] = [];
  const Y = 0.75; // piano del lettino

  function capsula(r: number, lunghezza: number, da: THREE.Vector3, a: THREE.Vector3, materiale = pelle, scala?: THREE.Vector3) {
    const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, lunghezza, 8, 20), materiale);
    m.position.copy(da).add(a).multiplyScalar(0.5);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.clone().sub(da).normalize());
    if (scala) m.scale.copy(scala);
    m.castShadow = m.receiveShadow = true;
    corpo.add(m);
    parti.push(m);
    return m;
  }
  function sfera(r: number, pos: THREE.Vector3, scala: THREE.Vector3, materiale = pelle) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 20), materiale);
    m.position.copy(pos);
    m.scale.copy(scala);
    m.castShadow = m.receiveShadow = true;
    corpo.add(m);
    parti.push(m);
    return m;
  }
  const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  // testa appoggiata, collo, schiena (spalle larghe, vita più stretta), bacino
  sfera(0.095, v(-0.95, Y + 0.105, 0), v(1.12, 0.92, 0.86));
  capsula(0.055, 0.08, v(-0.88, Y + 0.1, 0), v(-0.8, Y + 0.11, 0));
  // busto: capsula lungo il corpo, schiacciata in altezza e larga sulle spalle
  capsula(0.17, 0.42, v(-0.72, Y + 0.095, 0), v(-0.24, Y + 0.09, 0), pelle, v(0.62, 1, 1.38));
  sfera(0.1, v(-0.6, Y + 0.13, 0.11), v(1.2, 0.45, 1)); // scapola
  sfera(0.1, v(-0.6, Y + 0.13, -0.11), v(1.2, 0.45, 1)); // scapola
  sfera(0.16, v(-0.36, Y + 0.1, 0), v(1.3, 0.5, 1.05)); // zona lombare
  sfera(0.2, v(-0.1, Y + 0.1, 0), v(0.85, 0.5, 1.0), stoffa); // bacino con pantaloncini
  sfera(0.1, v(-0.06, Y + 0.15, 0.075), v(1, 0.7, 1), stoffa); // glutei
  sfera(0.1, v(-0.06, Y + 0.15, -0.075), v(1, 0.7, 1), stoffa);
  // braccia lungo i fianchi
  for (const z of [-1, 1]) {
    sfera(0.065, v(-0.7, Y + 0.08, 0.235 * z), v(1, 0.9, 1));
    capsula(0.048, 0.2, v(-0.68, Y + 0.06, 0.28 * z), v(-0.43, Y + 0.05, 0.3 * z));
    capsula(0.04, 0.2, v(-0.41, Y + 0.045, 0.305 * z), v(-0.16, Y + 0.04, 0.31 * z));
    sfera(0.045, v(-0.09, Y + 0.035, 0.31 * z), v(1.3, 0.55, 0.9));
  }
  // gambe
  for (const z of [-1, 1]) {
    capsula(0.085, 0.3, v(-0.02, Y + 0.085, 0.095 * z), v(0.4, Y + 0.075, 0.1 * z), stoffa).scale.set(1, 1, 1);
    capsula(0.08, 0.06, v(0.12, Y + 0.085, 0.095 * z), v(0.42, Y + 0.075, 0.1 * z));
    capsula(0.062, 0.32, v(0.46, Y + 0.07, 0.1 * z), v(0.86, Y + 0.055, 0.1 * z));
    capsula(0.04, 0.08, v(0.92, Y + 0.06, 0.1 * z), v(0.98, Y + 0.12, 0.1 * z));
  }

  // piastra di ritorno sotto l'addome (si vede il bordo e il cavo)
  const piastra = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.008, 0.2), materialeMetallo);
  piastra.position.set(-0.4, Y + 0.004, 0.2);
  scena.add(piastra);
  const cavoPiastra = new THREE.Mesh(
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3([v(-0.4, Y + 0.01, 0.3), v(-0.4, Y + 0.02, 0.42), v(-0.3, 0.4, 0.55), v(0.2, 0.05, 0.9)]), 32, 0.006, 6),
    new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.6 }),
  );
  scena.add(cavoPiastra);

  // ——— manipolo TX ———
  const tx = new THREE.Group();
  const materialeTx = new THREE.MeshStandardMaterial({ color: 0x2e3440, roughness: 0.35, metalness: 0.2 });
  const impugnatura = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.026, 0.16, 24), materialeTx);
  impugnatura.position.y = 0.11;
  const testaTx = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.022, 32), materialeTx);
  testaTx.position.y = 0.022;
  const anello = new THREE.Mesh(
    new THREE.TorusGeometry(0.05, 0.006, 10, 40),
    new THREE.MeshStandardMaterial({ color: 0xf2733a, emissive: 0xf2733a, emissiveIntensity: 0.2 }),
  );
  anello.rotation.x = Math.PI / 2;
  anello.position.y = 0.034;
  const elettrodo = new THREE.Mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.008, 32), materialeMetallo);
  elettrodo.position.y = 0.006;
  const cavoTx = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0x334155 }));
  cavoTx.position.y = 0.38;
  tx.add(impugnatura, testaTx, anello, elettrodo, cavoTx);
  tx.traverse((o) => ((o as THREE.Mesh).castShadow = true));
  scena.add(tx);

  // impulsi delle stimolazioni intorno al manipolo
  const impulso = new THREE.Mesh(
    new THREE.RingGeometry(0.055, 0.07, 40),
    new THREE.MeshBasicMaterial({ color: 0x2dd4bf, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }),
  );
  scena.add(impulso);

  // ——— calore: macchie luminose sulla pelle ———
  const trama = (() => {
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
    new THREE.MeshBasicMaterial({ map: trama, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 }),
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
      <button type="button" data-hud-vista>Vista di lato</button>
      <button type="button" data-hud-pulisci>Azzera calore</button>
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
  $('[data-hud-vista]').addEventListener('click', () => {
    vista = vista === 'alto' ? 'lato' : 'alto';
    $('[data-hud-vista]').textContent = vista === 'alto' ? 'Vista di lato' : 'Vista dall’alto';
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
    trascinando = true;
    canvas.setPointerCapture(e.pointerId);
    aggiornaPuntatore(e);
  });
  canvas.addEventListener('pointermove', (e) => {
    // col mouse il manipolo segue anche senza tenere premuto; col dito solo trascinando
    if (trascinando || e.pointerType === 'mouse') aggiornaPuntatore(e);
  });
  const lascia = () => (trascinando = false);
  canvas.addEventListener('pointerup', lascia);
  canvas.addEventListener('pointercancel', lascia);

  // ——— ridimensionamento ———
  function dimensiona() {
    const { width, height } = contenitore.getBoundingClientRect();
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    verticale = width / height < 1;
    camera.fov = verticale ? 50 : 38;
    camera.updateProjectionMatrix();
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
  const colore = new THREE.Color();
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
    tx.quaternion.setFromUnitVectors(su, normTx);

    const tecar = stato.inCorso ? stato.correnti.filter((c) => c.tipo === 'tecar') : [];
    const stimolazioni = stato.inCorso ? stato.correnti.filter((c) => c.tipo === 'stimolazione') : [];
    const principale = tecar[0] ?? stimolazioni[0];
    const materialeAnello = anello.material as THREE.MeshStandardMaterial;
    materialeAnello.color.set(principale?.colore ?? '#64748b');
    materialeAnello.emissive.set(principale?.colore ?? '#000000');
    materialeAnello.emissiveIntensity = principale ? 0.6 + (principale.intensita / 100) * 1.4 : 0;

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
    requestAnimationFrame(ciclo);
  }
  requestAnimationFrame(ciclo);

  return {
    distruggi() {
      document.removeEventListener('back4:stato', suStato);
      osservaDimensioni.disconnect();
      osservaVisibile.disconnect();
      renderer.dispose();
      contenitore.replaceChildren();
    },
  };
}
