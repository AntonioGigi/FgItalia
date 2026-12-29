/** Materiali di "Progetta il tuo studio": legno, similpelle, intonaco e pavimenti disegnati al momento, senza scaricare immagini */
import { CanvasTexture, NoColorSpace, RepeatWrapping, SRGBColorSpace, type BufferGeometry } from 'three';
import type { Stanza } from './studio';

/** Casuale ma sempre uguale: la stanza non cambia aspetto a ogni visita */
function dado(seme: number) {
  let a = seme;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function tela(lato: number, disegna: (x: CanvasRenderingContext2D, lato: number) => void, colore = true, ripeti = true): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = lato;
  disegna(c.getContext('2d')!, lato);
  const t = new CanvasTexture(c);
  t.colorSpace = colore ? SRGBColorSpace : NoColorSpace;
  if (ripeti) t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

/** Venature lungo x dentro un rettangolo */
function venature(x: CanvasRenderingContext2D, r: () => number, da: number, y0: number, largo: number, alto: number, colore: string, quante: number) {
  x.save();
  x.beginPath();
  x.rect(da, y0, largo, alto);
  x.clip();
  x.strokeStyle = colore;
  for (let i = 0; i < quante; i++) {
    const y = y0 + r() * alto;
    const onda = (r() - 0.5) * alto * 0.35;
    x.globalAlpha = 0.05 + r() * 0.16;
    x.lineWidth = 0.6 + r() * 1.8;
    x.beginPath();
    x.moveTo(da - 5, y);
    x.bezierCurveTo(da + largo * 0.3, y + onda, da + largo * 0.65, y - onda, da + largo + 5, y + onda * 0.3);
    x.stroke();
  }
  x.restore();
}

function punti(x: CanvasRenderingContext2D, r: () => number, lato: number, quanti: number, colori: string[], massimo: number) {
  for (let i = 0; i < quanti; i++) {
    x.globalAlpha = 0.12 + r() * 0.3;
    x.fillStyle = colori[Math.floor(r() * colori.length)];
    x.beginPath();
    x.arc(r() * lato, r() * lato, 0.4 + r() * massimo, 0, 7);
    x.fill();
  }
  x.globalAlpha = 1;
}

/** Legno chiaro neutro: il colore lo dà il materiale */
export const tramaLegno = () =>
  tela(512, (x, l) => {
    x.fillStyle = '#f2ece4';
    x.fillRect(0, 0, l, l);
    venature(x, dado(7), 0, 0, l, l, '#7a4f25', 190);
  });

/** Grana fine: rilievo della similpelle e dell'intonaco */
export const rilievoGrana = (seme: number, quanti: number, massimo: number) =>
  tela(
    256,
    (x, l) => {
      x.fillStyle = '#808080';
      x.fillRect(0, 0, l, l);
      punti(x, dado(seme), l, quanti, ['#ffffff', '#000000'], massimo);
    },
    false,
  );

/** Quanti metri copre una ripetizione del pavimento */
export const MODULO = 2.4;
const DOGHE = { rovere: ['#c4a079', '#ceac86', '#b99470', '#d4b594', '#c2a07c'], chiaro: ['#e2d0b3', '#d9c5a5', '#e9dabf', '#dccbb0', '#d3bf9f'] };

export function tramaPavimento(tipo: Stanza['pavimento']): { colore: CanvasTexture; rilievo: CanvasTexture; lucido: number } {
  const lato = 1024;
  if (tipo === 'rovere' || tipo === 'chiaro') {
    const file = 15;
    const alta = lato / file;
    const giunti = Array.from({ length: file }, (_, i) => ((i * 0.381966) % 1) * lato);
    const colori = DOGHE[tipo];
    return {
      lucido: 0.42,
      colore: tela(lato, (x) => {
        const r = dado(21);
        for (let i = 0; i < file; i++)
          for (const meta of [0, 1]) {
            // due doghe per fila; quella che esce a destra rientra a sinistra
            const da = giunti[i] + (meta * lato) / 2;
            const colore = colori[Math.floor(r() * colori.length)];
            const seme = Math.floor(r() * 1e6);
            for (const s of [da, da - lato]) {
              x.globalAlpha = 1;
              x.fillStyle = colore;
              x.fillRect(s, i * alta, lato / 2 + 1, alta + 1);
              venature(x, dado(seme), s, i * alta, lato / 2, alta, tipo === 'rovere' ? '#6b4320' : '#8d7550', 26);
              x.globalAlpha = 0.55;
              x.fillStyle = tipo === 'rovere' ? '#5d3c1e' : '#8f7b5c';
              x.fillRect(s, i * alta, 1.6, alta);
            }
            x.globalAlpha = 0.45;
            x.fillRect(0, i * alta, lato, 1.6);
          }
      }),
      rilievo: tela(
        lato,
        (x) => {
          x.fillStyle = '#fff';
          x.fillRect(0, 0, lato, lato);
          x.fillStyle = '#000';
          for (let i = 0; i < file; i++) {
            x.fillRect(0, i * alta, lato, 2.5);
            for (const s of [giunti[i], (giunti[i] + lato / 2) % lato]) x.fillRect(s, i * alta, 2.5, alta);
          }
        },
        false,
      ),
    };
  }
  // gres 60 × 60 con la fuga, oppure vinile continuo
  const gres = tipo === 'grigio';
  const passo = lato / 4;
  const fughe = (x: CanvasRenderingContext2D, largo: number) => {
    if (gres) for (let i = 0; i < 4; i++) {
      x.fillRect(i * passo, 0, largo, lato);
      x.fillRect(0, i * passo, lato, largo);
    }
  };
  return {
    lucido: gres ? 0.3 : 0.55,
    colore: tela(lato, (x) => {
      const r = dado(5);
      x.fillStyle = gres ? '#c6cacc' : '#6d8dab';
      x.fillRect(0, 0, lato, lato);
      if (gres) for (let i = 0; i < 16; i++) {
        x.globalAlpha = r() * 0.1;
        x.fillStyle = r() > 0.5 ? '#ffffff' : '#7d868c';
        x.fillRect((i % 4) * passo, Math.floor(i / 4) * passo, passo, passo);
      }
      punti(x, r, lato, 9000, gres ? ['#ffffff', '#8b9398', '#a9afb3'] : ['#8fabc4', '#55748f', '#b4c7d8'], 1.8);
      x.fillStyle = '#9aa1a6';
      fughe(x, 4);
    }),
    rilievo: tela(
      lato,
      (x) => {
        x.fillStyle = '#fff';
        x.fillRect(0, 0, lato, lato);
        x.fillStyle = '#000';
        fughe(x, 5);
      },
      false,
    ),
  };
}

/** Ombra morbida dove un oggetto tocca il pavimento */
export const tramaAppoggio = () =>
  tela(
    128,
    (x, l) => {
      // solo l'ombra: il rettangolo che la proietta sta fuori dalla tela
      x.shadowColor = 'rgba(20,26,36,1)';
      x.shadowBlur = 26;
      x.shadowOffsetX = l * 2;
      x.fillRect(-l * 2 + 24, 24, l - 48, l - 48);
    },
    true,
    false,
  );

/** Sfumatura scura lungo lo spigolo tra due superfici */
export const tramaSpigolo = () =>
  tela(
    64,
    (x, l) => {
      const g = x.createLinearGradient(0, l, 0, 0);
      g.addColorStop(0, 'rgba(24,28,38,0.42)');
      g.addColorStop(0.25, 'rgba(24,28,38,0.2)');
      g.addColorStop(0.6, 'rgba(24,28,38,0.06)');
      g.addColorStop(1, 'rgba(24,28,38,0)');
      x.fillStyle = g;
      x.fillRect(0, 0, l, l);
    },
    true,
    false,
  );

/** Fuori dalla finestra: cielo e verde sfocati */
export const tramaFuori = () =>
  tela(
    256,
    (x, l) => {
      const g = x.createLinearGradient(0, 0, 0, l);
      g.addColorStop(0, '#bfdcf3');
      g.addColorStop(0.6, '#eef6fb');
      g.addColorStop(0.74, '#dbe8d8');
      g.addColorStop(1, '#a9c3a0');
      x.fillStyle = g;
      x.fillRect(0, 0, l, l);
      const r = dado(3);
      x.filter = 'blur(7px)';
      for (let i = 0; i < 26; i++) {
        x.globalAlpha = 0.5;
        x.fillStyle = ['#8fb287', '#a8c69c', '#7ba077'][i % 3];
        x.beginPath();
        x.arc(r() * l, l * (0.82 + r() * 0.2), 10 + r() * 22, 0, 7);
        x.fill();
      }
    },
    true,
    false,
  );

/** La luce che passa dai vetri (due ante): bianco = passa. `forma` = larghezza / altezza della finestra */
export const tramaVetri = (forma: number) =>
  tela(
    512,
    (x, l) => {
      x.fillStyle = '#000';
      x.fillRect(0, 0, l, l);
      const h = (l * 0.68) / Math.hypot(1, forma);
      const w = h * forma;
      x.filter = 'blur(5px)';
      x.fillStyle = '#fff';
      x.fillRect((l - w) / 2, (l - h) / 2, w / 2 - 7, h);
      x.fillRect(l / 2 + 7, (l - h) / 2, w / 2 - 7, h);
    },
    true,
    false,
  );

/**
 * Coordinate della trama in metri, con la vena lungo il lato più lungo:
 * così legno e similpelle hanno la stessa grana su un piano grande e su una gamba sottile.
 */
export function inMetri(geo: BufferGeometry, metri: number): BufferGeometry {
  geo.computeBoundingBox();
  const { min, max } = geo.boundingBox!;
  const lati = [max.x - min.x, max.y - min.y, max.z - min.z];
  const lungo = lati.indexOf(Math.max(...lati));
  const { position: p, normal: n, uv } = geo.attributes;
  const leggi = (a: typeof p, i: number) => [a.getX(i), a.getY(i), a.getZ(i)];
  // ogni pezzo parte da un punto diverso della venatura
  const scarto = (lati[0] * 7.3 + lati[1] * 3.1 + lati[2] * 5.7) % 1;
  for (let i = 0; i < p.count; i++) {
    const nn = leggi(n, i).map(Math.abs);
    const faccia = nn.indexOf(Math.max(...nn));
    const assi = [0, 1, 2].filter((a) => a !== faccia);
    if (assi[1] === lungo) assi.reverse();
    const q = leggi(p, i);
    uv.setXY(i, q[assi[0]] / metri + scarto, q[assi[1]] / metri + scarto);
  }
  uv.needsUpdate = true;
  return geo;
}
