// Superfícies que ladrilham (pisos e papéis de parede) da vista em 3D, desenhadas uma vez em canvas e divididas por todas
// as áreas: o tamanho da textura não depende do tamanho do prédio. O tom de cada sala vem da cor do vértice.
import { BufferAttribute, type CanvasTexture, Color, PlaneGeometry } from 'three';
import type { FloorKind, WallStyle } from '../art/api';
import { mix } from '../art/core/color';
import { mulberry32 } from '../../../shared/hash';
import { relief } from './pattern';
import { paint } from './shape';

export const WALL_H = 2.7;

/** Pisos que o layout não distingue, mas o 3D sim: sala com mesa clara tem carpete; as outras, tábua corrida. */
export type Ground = FloorKind | 'wood_dark';

interface Surface {
  map: CanvasTexture;
  normalMap: CanvasTexture | null;
  /** Tiles que a textura cobre. */
  span: number;
  roughness: number;
}

/**
 * O mesmo desenho sai duas vezes: em cores e, para o relevo, em cinza. `ink` recebe a cor e a altura (0 a 1, com a força do
 * traço) e devolve a que vale naquela vez, então a junta funda cai sempre em cima da junta escura.
 */
type Ink = (color: string, height: number, alpha?: number) => string;
type Draw = (c: CanvasRenderingContext2D, rnd: () => number, ink: Ink) => void;
const COLORS: Ink = (color) => color;
const HEIGHTS: Ink = (_, height, alpha = 1) => `rgba(${Array(3).fill(Math.round(height * 255)).join()},${alpha})`;

/** Pontinhos claros e escuros. */
const speckle = (n: number, light: string, dark: string, size = 1.6): Draw => (c, rnd, ink) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < n; i++) {
    c.fillStyle = rnd() < 0.5 ? ink(light, 1, 0.12) : ink(dark, 0, 0.12);
    c.fillRect(rnd() * w, rnd() * w, size, size * (0.6 + rnd()));
  }
};

const planks = (base: string, dark: string, light: string): Draw => (c, rnd, ink) => {
  const { width: w } = c.canvas;
  const row = w / 16;
  for (let r = 0; r < 16; r++) {
    const from = rnd() * w * 0.4;
    for (let x = from; x < from + w - 1; ) {
      const len = Math.min(from + w - x, w * (0.3 + rnd() * 0.3));
      const color = ink(mix(base, rnd() < 0.5 ? dark : light, rnd() * 0.24), 0.8);
      const grain = Array.from({ length: 7 }, () => row * (0.08 + rnd() * 0.84));
      // a tábua que passa da borda continua do outro lado: a textura emenda
      for (const o of [0, -w]) {
        c.fillStyle = color;
        c.fillRect(x + o, r * row, len, row);
        c.strokeStyle = ink('rgba(80,45,20,.12)', 0, 0.14);
        c.lineWidth = w / 640;
        for (const g of grain) {
          c.beginPath();
          c.moveTo(x + o, r * row + g);
          c.bezierCurveTo(x + o + len * 0.3, r * row + g + w / 170, x + o + len * 0.7, r * row + g - w / 170, x + o + len, r * row + g);
          c.stroke();
        }
        c.strokeStyle = ink('rgba(60,32,14,.42)', 0);
        c.lineWidth = w / 340;
        c.strokeRect(x + o, r * row, len, row);
      }
      x += len;
    }
  }
};

/** Placas de `n` por `n`, com rejunte. */
const slabs = (n: number, colors: readonly string[], joint: string, line: number): Draw => (c, rnd, ink) => {
  const s = c.canvas.width / n;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      c.fillStyle = ink(mix(colors[(x + y) % colors.length], rnd() < 0.5 ? '#ffffff' : '#6d6a66', rnd() * 0.06), 0.8);
      c.fillRect(x * s, y * s, s, s);
      c.strokeStyle = ink(joint, 0);
      c.lineWidth = line;
      c.strokeRect(x * s, y * s, s, s);
    }
};

const veins: Draw = (c, rnd, ink) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < 26; i++) {
    let x = rnd() * w;
    let y = rnd() * w;
    c.strokeStyle = ink(`rgba(120,112,104,${0.08 + rnd() * 0.16})`, 0.8);
    c.lineWidth = 0.6 + rnd() * 1.6;
    c.beginPath();
    c.moveTo(x, y);
    for (let k = 0; k < 6; k++) c.lineTo((x += (rnd() - 0.3) * 46), (y += (rnd() - 0.4) * 40));
    c.stroke();
  }
};

const blades: Draw = (c, rnd, ink) => {
  const { width: w } = c.canvas;
  for (let i = 0; i < 9000; i++) {
    c.strokeStyle = ink(['rgba(95,145,70,.35)', 'rgba(165,205,125,.32)', 'rgba(70,120,60,.25)'][i % 3], [0.6, 1, 0.2][i % 3], 0.5);
    c.lineWidth = 1.2;
    const x = rnd() * w;
    const y = rnd() * w;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + (rnd() - 0.5) * 4, y - 3 - rnd() * 6);
    c.stroke();
  }
};

/** `depth` é a altura do relevo, em pontos da textura; zero dispensa a textura dele. */
const SPEC: Record<Ground, { px: number; span: number; roughness: number; depth: number; base: string; draw: Draw[] }> = {
  carpet: { px: 256, span: 2, roughness: 1, depth: 3, base: '#f4f4f4', draw: [speckle(5200, 'rgba(255,255,255,.5)', 'rgba(40,40,60,.13)')] },
  wood: { px: 1024, span: 4, roughness: 0.5, depth: 2.5, base: '#c4915f', draw: [planks('#c4915f', '#7a4a2a', '#e8c08d')] },
  wood_dark: { px: 1024, span: 4, roughness: 0.5, depth: 2.5, base: '#8f6446', draw: [planks('#8f6446', '#5a3520', '#b98a62')] },
  tile_check: { px: 256, span: 2, roughness: 0.32, depth: 1.2, base: '#fff', draw: [slabs(4, ['#f6f1e7', '#b9c7cc'], 'rgba(90,90,90,.28)', 2)] },
  tile_white: { px: 256, span: 2, roughness: 0.28, depth: 1.2, base: '#fff', draw: [slabs(4, ['#f3f7f8', '#e9f0f2'], 'rgba(110,140,150,.5)', 2.5)] },
  concrete: { px: 512, span: 8, roughness: 0.62, depth: 1.5, base: '#d3cfc8', draw: [slabs(2, ['#d6d2ca', '#d0ccc4'], 'rgba(110,104,96,.4)', 2), speckle(5000, 'rgba(255,255,255,.18)', 'rgba(70,66,60,.1)', 2.4)] },
  marble: { px: 512, span: 4, roughness: 0.24, depth: 0, base: '#fff', draw: [slabs(2, ['#f3eee6', '#e8e1d6'], 'rgba(130,118,100,.45)', 2), veins] },
  grass: { px: 512, span: 5.3, roughness: 1, depth: 2, base: '#86b567', draw: [blades] },
  sidewalk: { px: 256, span: 4, roughness: 0.9, depth: 2, base: '#d2cabd', draw: [slabs(4, ['#d6cec1', '#cbc3b5'], 'rgba(110,100,86,.55)', 2), speckle(1500, 'rgba(255,255,255,.2)', 'rgba(80,72,60,.12)')] },
  street: { px: 256, span: 4, roughness: 0.95, depth: 1.6, base: '#6b6d74', draw: [speckle(5200, 'rgba(255,255,255,.09)', 'rgba(20,20,28,.2)', 2)] },
};

const grounds = new Map<Ground, Surface>();

export function groundOf(kind: Ground): Surface {
  let s = grounds.get(kind);
  if (!s) {
    const spec = SPEC[kind];
    const draw = (c: CanvasRenderingContext2D, ink: Ink) => {
      const rnd = mulberry32(5 + spec.px + kind.length);
      c.fillStyle = ink(spec.base, 0.5);
      c.fillRect(0, 0, spec.px, spec.px);
      for (const d of spec.draw) d(c, rnd, ink);
    };
    const map = paint(spec.px, spec.px, (c) => draw(c, COLORS), true);
    const normalMap = spec.depth ? relief(blank(spec.px, spec.px, (c) => draw(c, HEIGHTS)), spec.depth) : null;
    grounds.set(kind, (s = { map, normalMap, span: spec.span, roughness: spec.roughness }));
  }
  return s;
}

function blank(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): CanvasRenderingContext2D {
  const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h });
  // o relevo lê o desenho de volta ponto a ponto
  const c = canvas.getContext('2d', { willReadFrequently: true })!;
  draw(c);
  return c;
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
const reliefs = new Map<WallStyle['pattern'], CanvasTexture>();
const PAPER = [512, 692] as const;

/** Papel de parede de 2 tiles de largura por uma parede de altura, com o relevo (o mesmo para todas as cores do padrão). */
export function wallpaper(style: WallStyle): { map: CanvasTexture; normalMap: CanvasTexture } {
  const key = `${style.base}|${style.trim}|${style.pattern}`;
  let map = papers.get(key);
  if (!map) papers.set(key, (map = paint(...PAPER, (c) => paper(c, style, COLORS), true)));
  let normalMap = reliefs.get(style.pattern);
  if (!normalMap) reliefs.set(style.pattern, (normalMap = relief(blank(...PAPER, (c) => paper(c, style, HEIGHTS)), 4)));
  return { map, normalMap };
}

function paper(c: CanvasRenderingContext2D, style: WallStyle, ink: Ink): void {
  const trim = style.trim ?? '#b99f7a';
  c.scale(PAPER[0] / 256, PAPER[1] / 346);
  const [w, h] = [256, 346];
  const y = (m: number) => h - (m / WALL_H) * h;
  const rnd = mulberry32(17);
  const fill = (color: string, height: number, ...at: [number, number, number, number]) => {
    c.fillStyle = ink(color, height);
    c.fillRect(...at);
  };
  /** Grão do reboco ou do papel: só relevo. */
  const plaster = (n: number, from = 0, to = h) => {
    for (let i = 0; i < n; i++) {
      c.fillStyle = ink('rgba(0,0,0,0)', rnd() < 0.5 ? 1 : 0, 0.05 + rnd() * 0.05);
      c.beginPath();
      c.ellipse(rnd() * w, from + rnd() * (to - from), 1 + rnd() * 3, 0.8 + rnd() * 2, rnd() * 3, 0, 7);
      c.fill();
    }
  };
  fill(style.base, 0.5, 0, 0, w, h);
  if (style.pattern === 'stripes') {
    for (let x = 0; x < w; x += 32) fill(mix(style.base, trim, 0.24), 0.56, x, 0, 16, h);
    plaster(2600);
  } else if (style.pattern === 'brick') {
    fill(style.base, 0.15, 0, 0, w, h);
    for (let r = 0; r < 26; r++)
      for (let i = 0; i < 4; i++) {
        const [x, top] = [i * 64 + (r % 2 ? 32 : 0) + 1.5, r * 13.4 + 1.5];
        const color = mix(mix(style.base, '#b5583f', 0.42 + ((r * 7 + i * 5) % 5) * 0.05), rnd() < 0.5 ? '#5e2f24' : '#e8b79a', rnd() * 0.14);
        const height = 0.62 + rnd() * 0.3;
        // o tijolo que passa da borda continua do outro lado
        for (const o of [0, -w]) {
          c.fillStyle = ink(color, height);
          c.beginPath();
          c.roundRect(x + o, top, 61, 10.4, 1.4);
          c.fill();
        }
      }
    for (let i = 0; i < 2600; i++) {
      c.fillStyle = rnd() < 0.5 ? ink('rgba(255,235,215,.16)', 1, 0.16) : ink('rgba(60,25,15,.16)', 0, 0.2);
      c.fillRect(rnd() * w, rnd() * h, 0.7 + rnd(), 0.7 + rnd());
    }
  } else if (style.pattern === 'wood_panel') {
    // lambri até a altura do encosto, com moldura
    for (let x = 0; x < w; x += 64) fill(mix(style.base, trim, 0.2), 0.54, x + 28, 0, 8, y(1.05));
    plaster(1600, 0, y(1.05));
    fill(mix('#b98252', trim, 0.3), 0.6, 0, y(1.05), w, h);
    for (let i = 0; i < 150; i++) {
      const x = rnd() * w;
      c.strokeStyle = ink(`rgba(70,38,16,${0.05 + rnd() * 0.12})`, 0, 0.12);
      c.lineWidth = 0.4 + rnd() * 0.8;
      c.beginPath();
      c.moveTo(x, y(1));
      c.bezierCurveTo(x + rnd() * 3, y(0.7), x - rnd() * 3, y(0.3), x, h);
      c.stroke();
    }
    for (let x = 0; x < w; x += 32) {
      fill('rgba(60,30,12,.45)', 0.1, x, y(1), 2, h);
      fill('rgba(255,240,215,.22)', 0.6, x + 2, y(1), 1.5, h);
    }
    fill(mix('#8a5a3c', trim, 0.25), 1, 0, y(1.08), w, 9);
  } else if (style.pattern === 'tiles') {
    // azulejo até 1,6 com uma faixa colorida
    plaster(1400, 0, y(1.6));
    fill('#f5fafb', 0.75, 0, y(1.6), w, h);
    c.strokeStyle = ink(mix(style.base, trim, 0.6), 0.1);
    c.lineWidth = 1.5;
    for (let r = 0; r * 32 < h; r++) for (let i = 0; i < 8; i++) if (h - r * 32 - 32 >= y(1.6) - 4) c.strokeRect(i * 32, h - r * 32 - 32, 32, 32);
    fill(trim, 0.9, 0, y(1.62), w, 12);
  } else if (style.pattern === 'marble') {
    veins(c, mulberry32(31), ink);
  } else {
    for (let r = 0; r < 11; r++) for (let i = 0; i < 8; i++) fill(mix(style.base, trim, 0.16), 0.62, i * 32 + (r % 2 ? 16 : 0) + 14, r * 32 + 14, 4, 4);
    plaster(2600);
  }
  if (ink === HEIGHTS) return;
  // o canto do piso e o do teto recebem menos luz
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(70,45,30,.12)');
  g.addColorStop(0.16, 'rgba(70,45,30,0)');
  g.addColorStop(0.8, 'rgba(70,45,30,0)');
  g.addColorStop(1, 'rgba(70,45,30,.22)');
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
}
