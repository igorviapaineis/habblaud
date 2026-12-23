// Superfícies que ladrilham (pisos e papéis de parede) da vista em 3D, desenhadas uma vez em canvas e divididas por todas
// as áreas: o tamanho da textura não depende do tamanho do prédio. O tom de cada sala vem da cor do vértice.
import { BufferAttribute, type CanvasTexture, Color, PlaneGeometry } from 'three';
import type { FloorKind, WallStyle } from '../art/api';
import { mix } from '../art/core/color';
import { mulberry32 } from '../../../shared/hash';
import { paint } from './shape';

export const WALL_H = 2.7;

/** Pisos que o layout não distingue, mas o 3D sim: sala com mesa clara tem carpete; as outras, tábua corrida. */
export type Ground = FloorKind | 'wood_dark';

interface Surface {
  map: CanvasTexture;
  /** Tiles que a textura cobre. */
  span: number;
  roughness: number;
}

type Draw = (c: CanvasRenderingContext2D, rnd: () => number) => void;

/** Pontinhos claros e escuros. */
const speckle = (n: number, light: string, dark: string, size = 1.6): Draw => (c, rnd) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < n; i++) {
    c.fillStyle = rnd() < 0.5 ? light : dark;
    c.fillRect(rnd() * w, rnd() * w, size, size * (0.6 + rnd()));
  }
};

const planks = (base: string, dark: string, light: string): Draw => (c, rnd) => {
  const { width: w } = c.canvas;
  const row = w / 16;
  for (let r = 0; r < 16; r++) {
    const from = rnd() * w * 0.4;
    for (let x = from; x < from + w - 1; ) {
      const len = Math.min(from + w - x, w * (0.3 + rnd() * 0.3));
      const color = mix(base, rnd() < 0.5 ? dark : light, rnd() * 0.24);
      const grain = Array.from({ length: 4 }, () => row * (0.12 + rnd() * 0.76));
      // a tábua que passa da borda continua do outro lado: a textura emenda
      for (const o of [0, -w]) {
        c.fillStyle = color;
        c.fillRect(x + o, r * row, len, row);
        c.strokeStyle = 'rgba(80,45,20,.13)';
        c.lineWidth = 1;
        for (const g of grain) {
          c.beginPath();
          c.moveTo(x + o, r * row + g);
          c.bezierCurveTo(x + o + len * 0.3, r * row + g + 3, x + o + len * 0.7, r * row + g - 3, x + o + len, r * row + g);
          c.stroke();
        }
        c.strokeStyle = 'rgba(60,32,14,.42)';
        c.lineWidth = 1.5;
        c.strokeRect(x + o, r * row, len, row);
      }
      x += len;
    }
  }
};

/** Placas de `n` por `n`, com rejunte. */
const slabs = (n: number, colors: readonly string[], joint: string, line: number): Draw => (c, rnd) => {
  const s = c.canvas.width / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      c.fillStyle = mix(colors[(x + y) % colors.length], rnd() < 0.5 ? '#ffffff' : '#6d6a66', rnd() * 0.06);
      c.fillRect(x * s, y * s, s, s);
      c.strokeStyle = joint;
      c.lineWidth = line;
      c.strokeRect(x * s, y * s, s, s);
    }
};

const veins: Draw = (c, rnd) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < 26; i++) {
    let x = rnd() * w;
    let y = rnd() * w;
    c.strokeStyle = `rgba(120,112,104,${0.08 + rnd() * 0.16})`;
    c.lineWidth = 0.6 + rnd() * 1.6;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 6; k++) c.lineTo((x += (rnd() - 0.3) * 46), (y += (rnd() - 0.4) * 40));
    c.stroke();
  }
};

const blades: Draw = (c, rnd) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < 9000; i++) {
    c.strokeStyle = ['rgba(95,145,70,.35)', 'rgba(165,205,125,.32)', 'rgba(70,120,60,.25)'][i % 3];
    c.lineWidth = 1.2;
    const x = rnd() * w;
    const y = rnd() * w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 6);
    c.stroke();
  }
};

const SPEC: Record<Ground, { px: number; span: number; roughness: number; base: string; draw: Draw[] }> = {
  carpet: { px: 256, span: 2, roughness: 1, base: '#f4f4f4', draw: [speckle(5200, 'rgba(255,255,255,.5)', 'rgba(40,40,60,.13)')] },
  wood: { px: 512, span: 4, roughness: 0.5, base: '#c4915f', draw: [planks('#c4915f', '#7a4a2a', '#e8c08d')] },
  wood_dark: { px: 512, span: 4, roughness: 0.5, base: '#8f6446', draw: [planks('#8f6446', '#5a3520', '#b98a62')] },
  tile_check: { px: 256, span: 2, roughness: 0.32, base: '#fff', draw: [slabs(4, ['#f6f1e7', '#b9c7cc'], 'rgba(90,90,90,.28)', 2)] },
  tile_white: { px: 256, span: 2, roughness: 0.28, base: '#fff', draw: [slabs(4, ['#f3f7f8', '#e9f0f2'], 'rgba(110,140,150,.5)', 2.5)] },
  concrete: { px: 512, span: 8, roughness: 0.62, base: '#d3cfc8', draw: [slabs(2, ['#d6d2ca', '#d0ccc4'], 'rgba(110,104,96,.4)', 2), speckle(5000, 'rgba(255,255,255,.18)', 'rgba(70,66,60,.1)', 2.4)] },
  marble: { px: 512, span: 4, roughness: 0.24, base: '#fff', draw: [slabs(2, ['#f3eee6', '#e8e1d6'], 'rgba(130,118,100,.45)', 2), veins] },
  grass: { px: 512, span: 5.3, roughness: 1, base: '#86b567', draw: [blades] },
  sidewalk: { px: 256, span: 4, roughness: 0.9, base: '#d2cabd', draw: [slabs(4, ['#d6cec1', '#cbc3b5'], 'rgba(110,100,86,.55)', 2), speckle(1500, 'rgba(255,255,255,.2)', 'rgba(80,72,60,.12)')] },
  street: { px: 256, span: 4, roughness: 0.95, base: '#6b6d74', draw: [speckle(5200, 'rgba(255,255,255,.09)', 'rgba(20,20,28,.2)', 2)] },
};

const grounds = new Map<Ground, Surface>();

export function groundOf(kind: Ground): Surface {
  let s = grounds.get(kind);
  if (!s) {
    const spec = SPEC[kind];
    const rnd = mulberry32(5 + spec.px + kind.length);
    const map = paint(spec.px, spec.px, (c) => {
      c.fillStyle = spec.base;
      c.fillRect(0, 0, spec.px, spec.px);
      for (const d of spec.draw) d(c, rnd);
    }, true);
    grounds.set(kind, (s = { map, span: spec.span, roughness: spec.roughness }));
  }
  return s;
}

/** Retângulo deitado no chão, com a textura presa às coordenadas do prédio (dois vizinhos emendam sem costura). */
export function patch(x: number, z: number, w: number, d: number, span: number, color = '#ffffff', y = 0): PlaneGeometry {
  const g = new PlaneGeometry(w, d);
  g.rotateX(-Math.PI / 2);
  g.translate(x + w / 2, y, z + d / 2);
  const p = g.getAttribute('position');
  const uv = g.getAttribute('uv');
  const rgb = new Color(color).toArray();
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / span, -p.getZ(i) / span);
  g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: p.count }, () => rgb).flat()), 3));
  return g;
}

const papers = new Map<string, CanvasTexture>();

/** Papel de parede de 2 tiles de largura por uma parede de altura. */
export function wallpaper(style: WallStyle): CanvasTexture {
  const key = `${style.base}|${style.trim}|${style.pattern}`;
  let t = papers.get(key);
  if (!t) papers.set(key, (t = paint(256, 346, (c) => paper(c, style), true)));
  return t;
}

function paper(c: CanvasRenderingContext2D, style: WallStyle): void {
  const trim = style.trim ?? '#b99f7a';
  const { width: w, height: h } = c.canvas;
  const y = (m: number) => h - (m / WALL_H) * h;
  c.fillStyle = style.base;
  c.fillRect(0, 0, w, h);
  if (style.pattern === 'stripes') {
    c.fillStyle = mix(style.base, trim, 0.24);
    for (let x = 0; x < w; x += 32) c.fillRect(x, 0, 16, h);
  } else if (style.pattern === 'brick') {
    for (let r = 0; r < 26; r++)
      for (let i = -1; i < 5; i++) {
        c.fillStyle = mix(style.base, '#b5583f', 0.42 + ((r * 7 + i * 5) % 5) * 0.05);
        c.fillRect(i * 64 + (r % 2 ? 32 : 0) + 1.5, r * 13.4 + 1.5, 61, 10.4);
      }
  } else if (style.pattern === 'wood_panel') {
    // lambri até a altura do encosto, com moldura
    c.fillStyle = mix(style.base, trim, 0.2);
    for (let x = 0; x < w; x += 64) c.fillRect(x + 28, 0, 8, y(1.05));
    c.fillStyle = mix('#b98252', trim, 0.3);
    c.fillRect(0, y(1.05), w, h);
    for (let x = 0; x < w; x += 32) {
      c.fillStyle = 'rgba(60,30,12,.3)';
      c.fillRect(x, y(1), 2, h);
      c.fillStyle = 'rgba(255,240,215,.22)';
      c.fillRect(x + 2, y(1), 1.5, h);
    }
    c.fillStyle = mix('#8a5a3c', trim, 0.25);
    c.fillRect(0, y(1.08), w, 9);
  } else if (style.pattern === 'tiles') {
    // azulejo até 1,6 com uma faixa colorida
    c.fillStyle = '#f5fafb';
    c.fillRect(0, y(1.6), w, h);
    c.strokeStyle = mix(style.base, trim, 0.6);
    c.lineWidth = 1.5;
    for (let r = 0; r * 32 < h; r++) for (let i = 0; i < 8; i++) if (h - r * 32 - 32 >= y(1.6) - 4) c.strokeRect(i * 32, h - r * 32 - 32, 32, 32);
    c.fillStyle = trim;
    c.fillRect(0, y(1.62), w, 12);
  } else if (style.pattern === 'marble') {
    veins(c, mulberry32(31));
  } else {
    c.fillStyle = mix(style.base, trim, 0.16);
    for (let r = 0; r < 11; r++) for (let i = 0; i < 8; i++) c.fillRect(i * 32 + (r % 2 ? 16 : 0) + 14, r * 32 + 14, 4, 4);
  }
  // o canto do piso e o do teto recebem menos luz
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(70,45,30,.12)');
  g.addColorStop(0.16, 'rgba(70,45,30,0)');
  g.addColorStop(0.8, 'rgba(70,45,30,0)');
  g.addColorStop(1, 'rgba(70,45,30,.22)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
