// Móveis do escritório em 3D. Cada um é desenhado com o centro do footprint na origem, a frente virada para +Z (sul) e
// 1 unidade = 1 tile. Quem não tem modelo aqui vira um bloco simples (a sala nunca fica com buraco).
import { type BufferGeometry, CircleGeometry, LatheGeometry, PlaneGeometry, TorusGeometry, Vector2 } from 'three';
import { FURNITURE, TILE, type FurnitureKind } from '../art/api';
import { mix } from '../art/core/color';
import type { FurniturePlacement, TileRect } from '../world/layout/types';
import { mulberry32 } from '../../../shared/hash';
import type { Shape } from './shape';

interface Look {
  variant?: string;
  rnd: () => number;
  accent: string;
}
type Maker = (s: Shape, o: Look) => void;

export const DESK_H = 0.78;
/** Altura do assento, para quem senta. */
export const SEAT_Y: Partial<Record<FurnitureKind, number>> = { office_chair: 0.5, office_chair_front: 0.5, stool: 0.52, armchair: 0.42, beanbag: 0.3, cafe_chair: 0.47, sofa: 0.42, bench: 0.46 };
export const YAW = { down: 0, up: Math.PI, right: Math.PI / 2, left: -Math.PI / 2 } as const;
/** Tela do monitor na mesa: centro e tamanho, com a frente para +Z. */
export const ARCADE_SCREEN = { x: 0, y: 1.33, z: 0.03, w: 0.58, h: 0.42, rx: -0.3 } as const;
export const SCREEN = { x: 0, y: DESK_H + 0.42, z: -0.115, w: 0.82, h: 0.47 } as const;

const WOOD: Record<string, string> = { wood: '#c48d5a', white: '#f3f0ea', dark: '#6b4a38' };
const SEAT: Record<string, string> = { black: '#444a57', blue: '#4f7fc0', red: '#c95a4c', green: '#5f9c6c', gray: '#8f97a4' };
const PUFF: Record<string, string> = { red: '#d3604f', blue: '#5585c4', yellow: '#e5b34c', green: '#67a36d' };
const BOOKS = ['#b5483d', '#2f5d8c', '#d9a441', '#3f7f5f', '#7a4b8c', '#d8cdb8', '#8a5a3c', '#46505f', '#c9713f', '#6f9bb8'];
const LEAF = ['#4f8a45', '#5f9d4f', '#3f7a3f', '#74ad5a'];
const CREAM = '#f4ede0';
const STEEL = '#aeb4bd';

const pick = <T,>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length) % list.length];

/** Folha comprida que nasce em (0,0,0), sobe e cai para +Z. */
function blade(len: number, width: number, bend: number): BufferGeometry {
  // folha miúda não precisa de curva fina: uma planta tem mais de cem
  const g = new PlaneGeometry(width, len, 2, len > 0.3 ? 7 : 3);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) / len + 0.5;
    const a = bend * t;
    const taper = Math.sin(Math.PI * Math.min(1, 0.12 + t * 0.88)) ** 0.6;
    const x = p.getX(i) * taper;
    p.setXYZ(i, x, (len * Math.sin(a)) / bend + Math.abs(x) * 0.25, (len * (1 - Math.cos(a))) / bend);
  }
  g.computeVertexNormals();
  return g;
}

/** Copa de folhas soltas em volta de um ponto. */
export function foliage(s: Shape, rnd: () => number, x: number, y: number, z: number, r: number, n: number, size = 0.17): void {
  s.ball(r * 0.72, '#3d7039', x, y, z, 'matte', { sy: 0.9 }, 10);
  for (let i = 0; i < n; i++) {
    const u = rnd() * 2 - 1;
    const a = rnd() * Math.PI * 2;
    const k = Math.sqrt(1 - u * u) * r * (0.72 + rnd() * 0.32);
    s.add(blade(size, size * 0.62, 1.1), pick(rnd, LEAF), 'leaf', x + Math.cos(a) * k, y + u * r * 0.92, z + Math.sin(a) * k, { ry: Math.PI / 2 - a, rx: 0.5 - u * 0.7 });
  }
}

function pot(s: Shape, r: number, h: number, color: string): void {
  s.add(new LatheGeometry([new Vector2(0, 0), new Vector2(r * 0.72, 0), new Vector2(r * 0.95, h * 0.85), new Vector2(r * 1.06, h * 0.87), new Vector2(r * 1.06, h), new Vector2(r * 0.9, h), new Vector2(r * 0.86, h * 0.9), new Vector2(0, h * 0.9)], 24), color, 'gloss', 0, 0, 0);
  s.cyl(r * 0.86, r * 0.86, 0.02, '#4c3527', 0, h * 0.89, 0);
}

const mug = (s: Shape, color: string, x: number, y: number, z: number): void => {
  s.cyl(0.042, 0.036, 0.095, color, x, y, z, 'gloss');
  s.cyl(0.036, 0.036, 0.004, '#4a2c1a', x, y + 0.093, z);
  s.add(new TorusGeometry(0.026, 0.008, 6, 12), color, 'gloss', x + 0.05, y + 0.05, z);
};

const laptop = (s: Shape, x: number, y: number, z: number, ry: number): void => {
  s.at(x, y, z, ry, () => {
    s.box(0.4, 0.018, 0.27, STEEL, 0, 0, 0, 'metal');
    s.slab(0.34, 0.003, 0.12, '#2b303a', 0, 0.018, -0.03);
    s.box(0.4, 0.26, 0.014, STEEL, 0, 0.01, -0.17, 'metal', { rx: -0.25 });
    s.slab(0.36, 0.22, 0.004, '#7fb4e6', 0, 0.03, -0.159, 'gloss', { rx: -0.25 });
  });
};

const COUNTER_H = 0.92;
/** Módulo de bancada: encosta no vizinho, sem fresta. */
const counter = (s: Shape, drawers: boolean): void => {
  s.slab(1, 0.1, 0.6, '#6b7280', 0, 0, -0.12).slab(1, COUNTER_H - 0.15, 0.68, '#f1ede4', 0, 0.1, -0.12, 'gloss');
  s.box(1.002, 0.05, 0.76, '#8d6a4c', 0, COUNTER_H - 0.05, -0.1, 'wood');
  if (drawers) for (let i = 0; i < 3; i++) s.box(0.9, 0.22, 0.02, '#fbf8f1', 0, 0.13 + i * 0.245, 0.23, 'gloss').slab(0.26, 0.02, 0.025, STEEL, 0, 0.29 + i * 0.245, 0.25, 'metal');
  else for (const x of [-0.235, 0.235]) s.box(0.43, 0.7, 0.02, '#fbf8f1', x, 0.13, 0.23, 'gloss').slab(0.02, 0.2, 0.025, STEEL, x * 0.25, 0.48, 0.25, 'metal');
};

/** Torneira pescoço de ganso, com o bico para +Z. */
const tap = (s: Shape, x: number, y: number, z: number): void => {
  s.cyl(0.014, 0.018, 0.22, STEEL, x, y, z, 'metal', undefined, 8).add(new TorusGeometry(0.055, 0.013, 6, 10, Math.PI), STEEL, 'metal', x, y + 0.22, z + 0.055, { ry: Math.PI / 2 }).cyl(0.013, 0.013, 0.05, STEEL, x, y + 0.17, z + 0.11, 'metal', undefined, 8);
};

const papers = (s: Shape, rnd: () => number, x: number, y: number, z: number): void => {
  for (let i = 0; i < 4; i++) s.slab(0.2, 0.006, 0.27, i % 2 ? '#ffffff' : '#f3efe4', x + rnd() * 0.02, y + i * 0.006, z, 'matte', { ry: (rnd() - 0.5) * 0.35 });
};

function bookRow(s: Shape, rnd: () => number, x0: number, x1: number, y: number, z: number, maxH: number): void {
  let x = x0;
  while (x < x1 - 0.05) {
    if (rnd() < 0.09 && x < x1 - 0.3) {
      // um enfeite no meio dos livros
      if (rnd() < 0.5) s.cyl(0.05, 0.075, 0.2, pick(rnd, ['#e8d9bd', '#6f9bb8', '#c9713f']), x + 0.13, y, z, 'gloss');
      else s.box(0.17, 0.2, 0.03, '#8a5a3c', x + 0.13, y, z, 'wood').slab(0.13, 0.15, 0.004, '#f2e3c4', x + 0.13, y + 0.025, z + 0.016);
      x += 0.28;
      continue;
    }
    const w = 0.035 + rnd() * 0.045;
    const h = maxH * (0.68 + rnd() * 0.28);
    s.slab(w, h, 0.22, pick(rnd, BOOKS), x + w / 2, y, z, 'matte', rnd() < 0.06 ? { rz: 0.14 } : undefined);
    x += w + 0.004;
  }
}

/** Armação de estante: laterais, fundo e prateleiras. Devolve a altura de cada vão. */
function shelving(s: Shape, w: number, h: number, d: number, rows: number, color: string): number[] {
  const t = 0.05;
  s.box(t, h, d, color, -w / 2 + t / 2, 0, 0, 'wood').box(t, h, d, color, w / 2 - t / 2, 0, 0, 'wood');
  s.slab(w - t, h - 0.04, 0.02, mix(color, '#3a2417', 0.25), 0, 0.02, -d / 2 + 0.02, 'wood');
  s.box(w + 0.06, 0.06, d + 0.04, color, 0, h, 0.01, 'wood').box(w, 0.1, d, color, 0, 0, 0, 'wood');
  const ys: number[] = [];
  for (let i = 0; i < rows; i++) {
    const y = 0.1 + ((h - 0.1) * i) / rows;
    if (i) s.box(w - t, 0.035, d - 0.02, color, 0, y - 0.035, 0, 'wood');
    ys.push(y);
  }
  return ys;
}

const desk: Maker = (s, o) => {
  const top = WOOD[o.variant ?? 'wood'] ?? WOOD.wood;
  const leg = o.variant === 'white' ? '#d9c3a3' : mix(top, '#3a2417', 0.22);
  s.box(1.94, 0.055, 0.94, top, 0, DESK_H - 0.055, 0, 'wood');
  // gaveteiro, pé lateral e painel da frente
  s.box(0.44, DESK_H - 0.09, 0.8, leg, 0.7, 0.03, -0.02, 'wood');
  for (let i = 0; i < 3; i++) s.box(0.39, 0.19, 0.02, top, 0.7, 0.07 + i * 0.215, 0.385, 'wood').cyl(0.012, 0.012, 0.12, STEEL, 0.7, 0.105 + i * 0.215, 0.405, 'metal', { rz: Math.PI / 2 }, 8);
  s.box(0.06, DESK_H - 0.06, 0.84, leg, -0.9, 0, 0, 'wood').slab(1.4, 0.42, 0.03, leg, -0.2, 0.3, -0.38, 'wood');
  // biombo baixo da ilha, na cor da sala
  s.box(1.9, 0.36, 0.035, mix(o.accent, '#e9e2d4', 0.45), 0, DESK_H - 0.02, -0.475, 'fabric');
  // monitor (a tela é uma malha à parte: muda com o que o agente faz)
  s.box(0.32, 0.018, 0.2, '#30343e', 0, DESK_H, -0.16, 'gloss').box(0.05, 0.2, 0.035, '#30343e', 0, DESK_H, -0.2, 'gloss');
  s.box(SCREEN.w + 0.05, SCREEN.h + 0.05, 0.04, '#262a33', SCREEN.x, SCREEN.y - SCREEN.h / 2 - 0.025, SCREEN.z - 0.025, 'gloss');
  // teclado, mouse e o que cada um deixa na mesa
  s.box(0.46, 0.022, 0.15, '#eceef1', -0.04, DESK_H, 0.31);
  for (let r = 0; r < 3; r++) for (let k = 0; k < 11; k++) s.slab(0.031, 0.008, 0.031, '#ffffff', -0.24 + k * 0.04, DESK_H + 0.021, 0.27 + r * 0.04);
  s.ball(0.034, '#eceef1', 0.29, DESK_H + 0.01, 0.32, 'gloss', { sy: 0.55, sz: 1.5 });
  mug(s, pick(o.rnd, [o.accent, '#ffffff', '#5b8fe0', '#e2604f']), 0.5, DESK_H, 0.12);
  papers(s, o.rnd, -0.66, DESK_H, 0.16);
  const extra = o.rnd();
  if (extra < 0.34) {
    s.cyl(0.07, 0.08, 0.02, '#c9713f', -0.72, DESK_H, -0.22, 'gloss').cyl(0.011, 0.011, 0.34, STEEL, -0.72, DESK_H, -0.22, 'metal', { rz: -0.2 }, 8);
    s.cyl(0.035, 0.095, 0.1, '#c9713f', -0.64, DESK_H + 0.3, -0.2, 'gloss', { rz: 0.35 });
  } else if (extra < 0.67) {
    s.at(-0.7, DESK_H, -0.24, 0, () => {
      pot(s, 0.065, 0.1, CREAM);
      for (let i = 0; i < 9; i++) s.add(blade(0.2, 0.045, 1.3), pick(o.rnd, LEAF), 'leaf', 0, 0.09, 0, { ry: (i / 9) * Math.PI * 2 });
    });
  } else {
    let y = DESK_H;
    for (let i = 0; i < 4; i++) {
      const h = 0.03 + o.rnd() * 0.02;
      s.slab(0.24, h, 0.17, pick(o.rnd, BOOKS), -0.7, y, -0.24, 'matte', { ry: (o.rnd() - 0.5) * 0.4 });
      y += h;
    }
  }
};

const chair: Maker = (s, o) => {
  const c = SEAT[o.variant ?? 'black'] ?? SEAT.black;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    s.box(0.25, 0.03, 0.04, '#3a3f4a', Math.sin(a) * 0.14, 0.06, Math.cos(a) * 0.14, 'gloss', { ry: a + Math.PI / 2 });
    s.ball(0.032, '#22252c', Math.sin(a) * 0.25, 0.034, Math.cos(a) * 0.25, 'gloss', undefined, 8);
  }
  s.cyl(0.025, 0.03, 0.34, STEEL, 0, 0.08, 0, 'metal');
  s.box(0.5, 0.1, 0.48, c, 0, 0.4, 0, 'fabric', undefined, 0.045);
  s.box(0.05, 0.3, 0.03, '#3a3f4a', 0, 0.42, -0.26, 'gloss', { rx: -0.08 });
  s.box(0.46, 0.5, 0.08, c, 0, 0.62, -0.27, 'fabric', { rx: -0.12 }, 0.038);
  for (const x of [-0.27, 0.27]) s.box(0.03, 0.2, 0.03, '#3a3f4a', x, 0.45, -0.06, 'gloss').box(0.055, 0.03, 0.27, '#3a3f4a', x, 0.64, -0.02, 'gloss');
};

const bookshelf: Maker = (s, o) => {
  s.at(0, 0, -0.24, 0, () => {
    const ys = shelving(s, 1.86, 2.02, 0.4, 5, '#a8703f');
    for (const y of ys) bookRow(s, o.rnd, -0.86, 0.86, y, 0.03, 0.34);
    s.at(0.6, 2.08, 0, 0, () => {
      pot(s, 0.09, 0.13, '#e8d9bd');
      for (let i = 0; i < 11; i++) s.add(blade(0.4, 0.05, 2.1), pick(o.rnd, LEAF), 'leaf', 0, 0.12, 0, { ry: (i / 11) * Math.PI * 2 });
    });
    s.box(0.4, 0.16, 0.26, '#d8c3a0', -0.45, 2.08, 0, 'fabric');
  });
};

const binders: Maker = (s, o) => {
  s.at(0, 0, -0.24, 0, () => {
    const ys = shelving(s, 0.9, 1.72, 0.4, 4, '#b98252');
    ys.forEach((y, r) => {
      if (r === 0) return void s.box(0.36, 0.26, 0.3, '#d8c3a0', -0.2, y, 0.02, 'fabric').box(0.36, 0.26, 0.3, '#8fa3b8', 0.2, y, 0.02, 'fabric');
      for (let i = 0; i < 9; i++) s.slab(0.075, 0.31, 0.26, pick(o.rnd, ['#4a78b8', '#e08a3e', '#5d9467', '#4a78b8']), -0.34 + i * 0.085, y, 0.03).slab(0.045, 0.09, 0.003, '#ffffff', -0.34 + i * 0.085, y + 0.16, 0.162);
    });
  });
};

const tallPlant: Maker = (s, o) => {
  const { rnd } = o;
  if (o.variant === 'palm') {
    pot(s, 0.23, 0.36, CREAM);
    s.cyl(0.035, 0.055, 0.75, '#8a6a48', 0, 0.3, 0, 'matte', { rz: 0.05 });
    for (let i = 0; i < 15; i++) s.add(blade(0.85 + rnd() * 0.25, 0.17, 1.5 + rnd() * 0.7), pick(rnd, LEAF), 'leaf', 0, 1, 0, { ry: i * 2.4 });
  } else if (o.variant === 'monstera') {
    pot(s, 0.23, 0.34, '#c9713f');
    for (let i = 0; i < 12; i++) {
      const a = i * 2.4;
      const h = 0.55 + rnd() * 0.75;
      const out = 0.16 + rnd() * 0.22;
      s.cyl(0.011, 0.013, h, '#5b8a4a', (Math.sin(a) * out) / 2, 0.3, (Math.cos(a) * out) / 2, 'matte', { rx: Math.cos(a) * 0.28, rz: -Math.sin(a) * 0.28 }, 6);
      s.add(new CircleGeometry(0.17 + rnd() * 0.06, 14), pick(rnd, LEAF), 'leaf', Math.sin(a) * out * 1.25, 0.32 + h, Math.cos(a) * out * 1.25, { ry: a, rx: -0.9, sy: 1.25 });
    }
  } else if (o.variant === 'bonsai') {
    s.box(0.62, 0.42, 0.62, '#7a5236', 0, 0, 0, 'wood').box(0.5, 0.12, 0.34, '#4f6f8c', 0, 0.42, 0, 'gloss');
    s.cyl(0.035, 0.06, 0.34, '#7a5638', -0.03, 0.5, 0, 'matte', { rz: 0.35 }).cyl(0.025, 0.035, 0.3, '#7a5638', -0.03, 0.76, 0, 'matte', { rz: -0.5 });
    foliage(s, rnd, -0.14, 0.92, 0, 0.17, 40, 0.09);
    foliage(s, rnd, 0.13, 1.08, 0.02, 0.2, 50, 0.09);
  } else {
    pot(s, 0.23, 0.36, '#dfe6ea');
    s.cyl(0.028, 0.045, 0.8, '#8a6a48', 0, 0.3, 0);
    foliage(s, rnd, 0, 1.36, 0, 0.42, 150);
  }
};

const smallPlant: Maker = (s, o) => {
  const { rnd } = o;
  pot(s, 0.17, 0.24, pick(rnd, ['#c9713f', CREAM, '#6f9bb8']));
  if (o.variant === 'flower') {
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.05 + rnd() * 0.12;
      const h = 0.26 + rnd() * 0.16;
      s.cyl(0.007, 0.007, h, '#5b8a4a', Math.sin(a) * r, 0.2, Math.cos(a) * r, 'matte', undefined, 5);
      const c = pick(rnd, ['#e47aa8', '#f2c14e', '#e2604f', '#ffffff']);
      for (let k = 0; k < 5; k++) s.ball(0.03, c, Math.sin(a) * r + Math.cos(k * 1.257) * 0.036, 0.21 + h, Math.cos(a) * r + Math.sin(k * 1.257) * 0.036, 'matte', { sy: 0.5 }, 7);
      s.ball(0.022, '#f0b03a', Math.sin(a) * r, 0.22 + h, Math.cos(a) * r, 'matte', undefined, 7);
    }
    for (let i = 0; i < 12; i++) s.add(blade(0.24, 0.07, 1.4), pick(rnd, LEAF), 'leaf', 0, 0.2, 0, { ry: i * 2.4 });
  } else if (o.variant === 'succulent') {
    for (let ring = 0; ring < 3; ring++) for (let i = 0; i < 9 - ring * 2; i++) s.cyl(0.004, 0.034, 0.2 - ring * 0.02, pick(rnd, ['#7fb08a', '#8fbf95', '#6a9f7c']), 0, 0.2, 0, 'matte', { ry: (i / (9 - ring * 2)) * Math.PI * 2 + ring, rx: 0.95 - ring * 0.35 }, 6);
  } else for (let i = 0; i < 26; i++) s.add(blade(0.34 + rnd() * 0.16, 0.055, 1.5 + rnd()), pick(rnd, LEAF), 'leaf', 0, 0.21, 0, { ry: i * 2.4 });
};

const armchair: Maker = (s) => {
  const c = '#4f74ad';
  s.box(0.86, 0.26, 0.8, c, 0, 0.1, 0, 'fabric', undefined, 0.07).box(0.58, 0.14, 0.6, mix(c, '#ffffff', 0.12), 0, 0.33, 0.06, 'fabric', undefined, 0.06);
  s.box(0.86, 0.62, 0.2, c, 0, 0.26, -0.32, 'fabric', { rx: -0.1 }, 0.08);
  for (const x of [-0.37, 0.37]) s.box(0.17, 0.4, 0.74, c, x, 0.16, 0.02, 'fabric', undefined, 0.07);
  s.box(0.34, 0.3, 0.12, CREAM, 0.08, 0.45, -0.16, 'fabric', { rx: -0.3, rz: 0.12 }, 0.05);
  for (const x of [-0.34, 0.34]) for (const z of [-0.3, 0.3]) s.cyl(0.03, 0.02, 0.1, '#5a3b27', x, 0, z, 'wood', undefined, 8);
};

const MAKERS: Partial<Record<FurnitureKind, Maker>> = {
  desk,
  desk_back: desk,
  office_chair: chair,
  office_chair_front: chair,
  bookshelf,
  binder_shelf: binders,
  plant_tall: tallPlant,
  plant_small: smallPlant,
  armchair,
  beanbag: (s, o) => {
    const c = PUFF[o.variant ?? 'red'] ?? PUFF.red;
    s.add(new LatheGeometry([[0, 0], [0.34, 0.02], [0.43, 0.13], [0.38, 0.29], [0.24, 0.42], [0.1, 0.48], [0, 0.49]].map(([x, y]) => new Vector2(x, y)), 26), c, 'fabric', 0, 0, 0, { rx: 0.14 });
    s.ball(0.035, mix(c, '#000000', 0.25), 0, 0.49, 0.06, 'fabric', undefined, 8);
  },
  coffee_table: (s, o) => {
    s.box(1.5, 0.05, 0.72, '#b57a48', 0, 0.36, 0, 'wood').box(1.34, 0.03, 0.58, '#9c6538', 0, 0.14, 0, 'wood');
    for (const x of [-0.68, 0.68]) for (const z of [-0.29, 0.29]) s.cyl(0.03, 0.022, 0.37, '#8a5a3c', x, 0, z, 'wood', undefined, 10);
    papers(s, o.rnd, -0.4, 0.41, 0.05);
    s.slab(0.24, 0.02, 0.3, o.accent, 0.42, 0.41, 0.08, 'gloss', { ry: 0.3 }).slab(0.24, 0.02, 0.3, '#5b8fe0', 0.44, 0.43, 0.06, 'gloss', { ry: -0.1 });
    mug(s, '#ffffff', -0.05, 0.41, 0.18);
    s.cyl(0.03, 0.06, 0.18, '#6f9bb8', 0.05, 0.41, -0.12, 'gloss');
    for (let i = 0; i < 5; i++) s.ball(0.035, i % 2 ? '#f2c14e' : '#e47aa8', 0.05 + Math.sin(i * 1.3) * 0.07, 0.68 + (i % 3) * 0.04, -0.12 + Math.cos(i * 1.3) * 0.07, 'matte', undefined, 8).cyl(0.005, 0.005, 0.2, '#5b8a4a', 0.05 + Math.sin(i * 1.3) * 0.035, 0.53, -0.12 + Math.cos(i * 1.3) * 0.035, 'matte', undefined, 5);
  },
  meeting_table: (s, o) => {
    s.box(2.8, 0.06, 1.7, '#c48d5a', 0, 0.7, 0, 'wood', undefined, 0.03);
    for (const x of [-0.85, 0.85]) s.box(0.14, 0.68, 0.9, '#8a5a3c', x, 0.02, 0, 'wood').box(0.3, 0.04, 1.2, '#8a5a3c', x, 0, 0, 'wood');
    laptop(s, -0.8, 0.76, -0.45, Math.PI);
    laptop(s, 0.75, 0.76, 0.45, 0);
    papers(s, o.rnd, 0.1, 0.76, 0.1);
    mug(s, o.accent, -0.3, 0.76, 0.4);
    s.cyl(0.2, 0.12, 0.08, CREAM, 0, 0.76, -0.25, 'gloss');
    for (let i = 0; i < 5; i++) s.ball(0.055, pick(o.rnd, ['#d3604f', '#e5b34c', '#7fb35a']), Math.cos(i * 1.257) * 0.09, 0.86, -0.25 + Math.sin(i * 1.257) * 0.09, 'gloss', undefined, 10);
  },
  cafe_table: (s, o) => {
    s.cyl(0.42, 0.42, 0.04, '#d9b48a', 0, 0.68, 0, 'wood', undefined, 32).cyl(0.03, 0.03, 0.66, STEEL, 0, 0.03, 0, 'metal').cyl(0.22, 0.26, 0.03, STEEL, 0, 0, 0, 'metal');
    laptop(s, 0, 0.72, 0, 0);
    mug(s, o.accent, 0.28, 0.72, 0.08);
  },
  stool: (s, o) => {
    s.cyl(0.23, 0.21, 0.08, mix(o.accent, '#ffffff', 0.15), 0, 0.44, 0, 'fabric');
    for (let i = 0; i < 4; i++) s.cyl(0.018, 0.014, 0.46, '#8a5a3c', Math.sin(i * 1.571 + 0.785) * 0.17, 0, Math.cos(i * 1.571 + 0.785) * 0.17, 'wood', { rx: -Math.cos(i * 1.571 + 0.785) * 0.12, rz: Math.sin(i * 1.571 + 0.785) * 0.12 }, 8);
    s.add(new TorusGeometry(0.17, 0.01, 6, 24), STEEL, 'metal', 0, 0.2, 0, { rx: Math.PI / 2 });
  },
  trash_bin: (s) => void s.cyl(0.17, 0.13, 0.38, '#7f8a99', 0, 0, 0, 'metal').ball(0.07, '#ffffff', 0.04, 0.37, 0.02, 'matte', undefined, 7).ball(0.06, '#f3efe4', -0.05, 0.37, -0.03, 'matte', undefined, 7),
  printer: (s, o) => {
    s.box(0.78, 0.56, 0.62, '#d9c3a3', 0, 0, -0.12, 'wood').box(0.34, 0.44, 0.02, '#f1e6d2', -0.185, 0.06, 0.195, 'wood').box(0.34, 0.44, 0.02, '#f1e6d2', 0.185, 0.06, 0.195, 'wood');
    s.box(0.62, 0.3, 0.5, '#eceef1', 0, 0.56, -0.13, 'gloss', undefined, 0.05).box(0.48, 0.05, 0.3, '#3a3f4a', 0, 0.6, 0.08, 'gloss').box(0.16, 0.02, 0.08, '#5b8fe0', 0.18, 0.86, 0.02, 'gloss');
    papers(s, o.rnd, 0, 0.65, 0.12);
  },
  filing_cabinet: (s) => {
    s.box(0.62, 1.12, 0.6, '#8f9aa8', 0, 0, -0.15, 'gloss');
    for (let i = 0; i < 4; i++) s.box(0.55, 0.24, 0.02, '#a5afbc', 0, 0.05 + i * 0.265, 0.15, 'gloss').box(0.18, 0.025, 0.03, '#e3e7ec', 0, 0.19 + i * 0.265, 0.17, 'metal');
    s.box(0.3, 0.13, 0.22, '#d8c3a0', -0.08, 1.12, -0.15, 'fabric');
  },
  glass_partition: (s, o) => {
    const along = o.variant === 'h' || !o.variant;
    s.at(0, 0, 0, along ? 0 : Math.PI / 2, () => {
      s.slab(1, 1.05, 0.03, '#cfe9f4', 0, 0.08, 0, 'glass').slab(1, 0.08, 0.08, '#aab2be', 0, 0, 0, 'metal').slab(1, 0.045, 0.06, '#c3c9d1', 0, 1.12, 0, 'metal');
      for (const x of [-0.485, 0.485]) s.slab(0.03, 1.12, 0.06, '#aab2be', x, 0, 0, 'metal');
    });
  },
  water_cooler: (s) => {
    s.box(0.42, 0.95, 0.4, '#eef1f4', 0, 0, -0.18, 'gloss').box(0.3, 0.2, 0.05, '#5c667c', 0, 0.62, 0.02, 'gloss');
    for (const [x, c] of [[-0.07, '#4f8fe0'], [0.07, '#e05a5a']] as const) s.box(0.05, 0.05, 0.05, c, x, 0.74, 0.05, 'gloss');
    s.cyl(0.15, 0.15, 0.3, '#9fd4f2', 0, 1.03, -0.18, 'gloss', undefined, 18).cyl(0.06, 0.15, 0.08, '#9fd4f2', 0, 0.95, -0.18, 'gloss', undefined, 18).cyl(0.155, 0.155, 0.02, '#7fbde4', 0, 1.18, -0.18, 'gloss', undefined, 18);
    s.cyl(0.045, 0.035, 0.3, '#ffffff', 0.25, 0.55, -0.12, 'gloss', undefined, 10);
  },
  counter: (s, o) => {
    counter(s, o.variant === 'drawers');
    s.cyl(0.1, 0.07, 0.06, CREAM, -0.2, COUNTER_H, -0.18, 'gloss');
    for (let i = 0; i < 4; i++) s.ball(0.045, pick(o.rnd, ['#d3604f', '#e5b34c', '#7fb35a']), -0.2 + Math.cos(i * 1.6) * 0.05, COUNTER_H + 0.07, -0.18 + Math.sin(i * 1.6) * 0.05, 'gloss', undefined, 8);
    s.cyl(0.05, 0.05, 0.2, pick(o.rnd, ['#c9713f', '#6f9bb8', '#5d9467']), 0.24, COUNTER_H, -0.26, 'gloss').cyl(0.052, 0.052, 0.03, '#8a5a3c', 0.24, COUNTER_H + 0.2, -0.26, 'wood');
  },
  counter_sink: (s) => {
    counter(s, false);
    s.box(0.62, 0.02, 0.42, '#c3c9d1', 0, COUNTER_H - 0.005, -0.06, 'metal').slab(0.52, 0.012, 0.32, '#5d6573', 0, COUNTER_H + 0.008, -0.04, 'gloss');
    tap(s, 0, COUNTER_H, -0.26);
    s.cyl(0.03, 0.03, 0.13, '#7fb35a', 0.36, COUNTER_H, -0.3, 'gloss', undefined, 10);
  },
  coffee_machine: (s) => {
    counter(s, true);
    const y = COUNTER_H;
    s.box(0.6, 0.5, 0.36, '#343944', 0, y, -0.24, 'gloss').box(0.64, 0.06, 0.46, STEEL, 0, y, -0.18, 'metal').box(0.62, 0.12, 0.44, STEEL, 0, y + 0.4, -0.2, 'metal');
    s.box(0.16, 0.05, 0.14, STEEL, 0, y + 0.3, 0, 'metal').cyl(0.02, 0.015, 0.05, STEEL, 0, y + 0.25, 0, 'metal', undefined, 8);
    s.slab(0.12, 0.06, 0.01, '#7fd0ff', 0.17, y + 0.43, 0.025, 'glow').ball(0.018, '#5fd07a', -0.2, y + 0.46, 0.022, 'glow', undefined, 6).ball(0.018, '#f2c14e', -0.13, y + 0.46, 0.022, 'glow', undefined, 6);
    mug(s, '#ffffff', 0, y + 0.06, 0);
    s.cyl(0.11, 0.075, 0.16, '#7a5236', 0.12, y + 0.52, -0.22, 'gloss');
    for (let i = 0; i < 3; i++) s.cyl(0.042, 0.034, 0.08, '#ffffff', -0.2 + i * 0.09, y + 0.52, -0.22, 'gloss', undefined, 10);
  },
  microwave: (s) => {
    counter(s, false);
    const y = COUNTER_H;
    s.box(0.7, 0.38, 0.42, '#e6e9ed', 0, y, -0.2, 'gloss').box(0.44, 0.27, 0.02, '#2b303a', -0.09, y + 0.055, 0.015, 'gloss').slab(0.02, 0.25, 0.03, STEEL, 0.155, y + 0.065, 0.03, 'metal');
    s.slab(0.12, 0.05, 0.012, '#7be08a', 0.25, y + 0.27, 0.015, 'glow');
    for (let i = 0; i < 6; i++) s.slab(0.03, 0.025, 0.012, '#9aa2ae', 0.21 + (i % 2) * 0.07, y + 0.08 + Math.floor(i / 2) * 0.055, 0.015);
  },
  fridge: (s) => {
    s.box(0.9, 1.92, 0.72, '#dfe5ea', 0, 0.03, -0.12, 'gloss', undefined, 0.05).box(0.86, 0.55, 0.03, '#eef2f5', 0, 1.36, 0.25, 'gloss').box(0.86, 1.27, 0.03, '#eef2f5', 0, 0.06, 0.25, 'gloss');
    s.box(0.035, 0.3, 0.05, STEEL, -0.35, 1.46, 0.28, 'metal').box(0.035, 0.5, 0.05, STEEL, -0.35, 0.72, 0.28, 'metal');
    s.slab(0.15, 0.19, 0.006, '#fff3b0', 0.13, 1.02, 0.267).slab(0.13, 0.16, 0.006, '#ffd1dc', 0.0, 0.86, 0.267, 'matte', { rz: 0.12 }).slab(0.05, 0.05, 0.012, '#e05a5a', 0.13, 1.19, 0.268, 'gloss');
  },
  vending_machine: (s, o) => {
    s.box(0.94, 1.95, 0.74, '#c94a52', 0, 0.02, -0.1, 'gloss', undefined, 0.05).slab(0.58, 1.25, 0.02, '#fff3d2', -0.12, 0.58, 0.272, 'glow');
    const snacks = ['#e05a5a', '#f2c14e', '#3f7fd8', '#4cae6a', '#ec8a3c', '#8d66cf', '#e47aa8'];
    for (let row = 0; row < 5; row++) {
      s.slab(0.58, 0.02, 0.06, '#c9b98a', -0.12, 0.6 + row * 0.24, 0.3, 'metal');
      for (let k = 0; k < 4; k++) s.slab(0.09, 0.15, 0.03, pick(o.rnd, snacks), -0.33 + k * 0.14, 0.62 + row * 0.24, 0.3, 'gloss');
    }
    s.slab(0.6, 1.27, 0.012, '#cfe9f4', -0.12, 0.57, 0.335, 'glass').box(0.2, 0.62, 0.03, '#2f333d', 0.32, 0.98, 0.28, 'gloss').slab(0.12, 0.06, 0.012, '#7fd0ff', 0.32, 1.46, 0.3, 'glow');
    for (let i = 0; i < 6; i++) s.slab(0.035, 0.035, 0.012, '#d9dde3', 0.29 + (i % 2) * 0.06, 1.16 + Math.floor(i / 2) * 0.07, 0.3);
    s.box(0.58, 0.2, 0.03, '#22262f', -0.12, 0.2, 0.275, 'gloss');
  },
  cafe_chair: (s) => {
    s.box(0.42, 0.04, 0.4, '#d9a066', 0, 0.42, 0, 'wood').box(0.4, 0.2, 0.035, '#d9a066', 0, 0.68, -0.2, 'wood', { rx: -0.1 });
    for (const x of [-0.17, 0.17]) {
      s.cyl(0.014, 0.012, 0.42, '#4a505c', x, 0, 0.16, 'metal', undefined, 7).cyl(0.014, 0.012, 0.88, '#4a505c', x, 0, -0.18, 'metal', { rx: -0.05 }, 7);
    }
  },
  sofa: (s) => {
    const c = '#5f7fa8';
    const light = mix(c, '#ffffff', 0.14);
    s.box(2.7, 0.24, 0.84, mix(c, '#1a2433', 0.18), 0, 0.09, -0.04, 'fabric').box(2.7, 0.6, 0.24, c, 0, 0.22, -0.38, 'fabric', { rx: -0.08 }, 0.08);
    for (const x of [-1.33, 1.33]) s.box(0.24, 0.5, 0.86, c, x, 0.09, -0.03, 'fabric', undefined, 0.09);
    for (let i = 0; i < 3; i++) s.box(0.78, 0.15, 0.62, light, (i - 1) * 0.8, 0.31, 0.06, 'fabric', undefined, 0.05).box(0.76, 0.36, 0.16, light, (i - 1) * 0.8, 0.44, -0.24, 'fabric', { rx: -0.16 }, 0.06);
    s.box(0.34, 0.32, 0.12, '#e5b34c', -0.98, 0.47, -0.1, 'fabric', { rx: -0.3, rz: 0.12 }, 0.05).box(0.34, 0.32, 0.12, '#d3604f', 0.98, 0.47, -0.1, 'fabric', { rx: -0.3, rz: -0.1 }, 0.05);
    for (const x of [-1.25, 1.25]) for (const z of [-0.36, 0.3]) s.cyl(0.03, 0.022, 0.1, '#6b4a38', x, 0, z, 'wood', undefined, 8);
  },
  bench: (s) => {
    for (const z of [-0.16, 0, 0.16]) s.box(1.75, 0.05, 0.13, '#c48d5a', 0, 0.41, z, 'wood');
    for (const x of [-0.7, 0.7]) s.box(0.06, 0.41, 0.42, '#4a505c', x, 0, 0, 'metal');
  },
  reception_desk: (s, o) => {
    s.box(2.9, 0.98, 0.16, '#a87850', 0, 0, 0.32, 'wood').box(3, 0.05, 0.36, '#f1ede4', 0, 0.98, 0.28, 'gloss').box(2.86, 0.05, 0.66, '#8d6a4c', 0, 0.72, -0.05, 'wood');
    for (const x of [-1.4, 1.4]) s.box(0.12, 0.98, 0.72, '#a87850', x, 0, -0.02, 'wood');
    for (let i = 0; i < 9; i++) s.slab(0.05, 0.8, 0.03, '#c99a6c', -1.2 + i * 0.3, 0.09, 0.415, 'wood');
    s.slab(2.6, 0.03, 0.02, '#ffe0a8', 0, 0.92, 0.41, 'glow');
    laptop(s, -0.55, 0.77, -0.08, Math.PI);
    s.cyl(0.075, 0.09, 0.025, STEEL, 0.95, 1.03, 0.3, 'metal').ball(0.062, '#e2b659', 0.95, 1.05, 0.3, 'metal', { sy: 0.75 }, 12);
    papers(s, o.rnd, 0.35, 0.77, -0.05);
    s.cyl(0.05, 0.06, 0.16, '#6f9bb8', -1.15, 1.03, 0.28, 'gloss');
    foliage(s, o.rnd, -1.15, 1.27, 0.28, 0.11, 12, 0.1);
  },
  pingpong_table: (s) => {
    const y = 0.74;
    s.box(2.9, 0.045, 1.6, '#2f72b8', 0, y - 0.045, 0, 'gloss');
    for (const z of [-0.785, 0, 0.785]) s.slab(2.9, 0.003, z ? 0.03 : 0.014, '#f4f6f8', 0, y, z);
    for (const x of [-1.435, 1.435]) s.slab(0.03, 0.003, 1.6, '#f4f6f8', x, y, 0);
    s.slab(0.012, 0.15, 1.72, '#dfe7ee', 0, y, 0, 'glass').slab(0.02, 0.015, 1.72, '#ffffff', 0, y + 0.15, 0);
    for (const z of [-0.86, 0.86]) s.slab(0.03, 0.18, 0.03, '#3a3f4b', 0, y - 0.02, z, 'metal');
    for (const x of [-1.05, 1.05]) for (const z of [-0.55, 0.55]) s.cyl(0.025, 0.025, y - 0.05, '#3a3f4b', x, 0, z, 'metal', undefined, 8);
    for (const x of [-1.05, 1.05]) s.slab(0.04, 0.04, 1.1, '#3a3f4b', x, 0.18, 0, 'metal');
  },
  arcade: (s) => {
    const c = '#5b3f9a';
    s.box(0.82, 0.95, 0.74, c, 0, 0, -0.08, 'gloss').box(0.82, 0.95, 0.36, c, 0, 0.9, -0.27, 'gloss');
    for (const x of [-0.4, 0.4]) s.box(0.05, 1.85, 0.66, mix(c, '#ffffff', 0.12), x, 0, -0.12, 'gloss').slab(0.052, 0.5, 0.1, '#e47aa8', x, 0.4, 0, 'gloss', { rx: 0.5 }).slab(0.053, 0.5, 0.06, '#36b0b0', x, 0.4, 0.12, 'gloss', { rx: 0.5 });
    s.box(0.66, 0.5, 0.03, '#1a1f2e', 0, 1.08, 0.0, 'gloss', { rx: -0.3 });
    s.box(0.8, 0.2, 0.3, '#f2c14e', 0, 1.68, -0.02, 'glow').box(0.76, 0.05, 0.32, mix(c, '#ffffff', 0.3), 0, 0.93, 0.2, 'gloss', { rx: 0.16 });
    s.cyl(0.012, 0.012, 0.1, '#2a2e38', -0.2, 0.97, 0.2, 'metal', undefined, 6).ball(0.035, '#e05a5a', -0.2, 1.08, 0.2, 'gloss', undefined, 8);
    ['#3f7fd8', '#f2c14e', '#4cae6a'].forEach((k, i) => s.cyl(0.028, 0.028, 0.025, k, 0.06 + i * 0.09, 0.965, 0.21, 'gloss', { rx: 0.16 }, 10));
    s.box(0.3, 0.26, 0.02, '#33235c', 0, 0.42, 0.295, 'gloss').slab(0.03, 0.06, 0.012, '#f2a03d', -0.06, 0.55, 0.31, 'glow').slab(0.03, 0.06, 0.012, '#f2a03d', 0.06, 0.55, 0.31, 'glow');
  },
  toilet_stall: (s) => {
    const c = '#a9c4cf';
    for (const x of [-0.97, 0.97]) s.slab(0.05, 1.75, 1.8, c, x, 0.14, 0, 'gloss');
    for (const [x, w] of [[-0.72, 0.5], [0.72, 0.5]] as const) s.slab(w, 1.75, 0.05, c, x, 0.14, 0.9, 'gloss');
    s.slab(2, 0.05, 0.06, STEEL, 0, 1.9, 0.9, 'metal');
    for (const x of [-0.97, -0.47, 0.47, 0.97]) s.cyl(0.022, 0.022, 0.15, STEEL, x, 0, 0.9, 'metal', undefined, 6);
    s.box(0.42, 0.4, 0.2, '#ffffff', 0, 0.42, -0.78, 'gloss').cyl(0.2, 0.14, 0.4, '#ffffff', 0, 0, -0.42, 'gloss', { sz: 1.25 }, 18).cyl(0.215, 0.215, 0.04, '#eef2f5', 0, 0.4, -0.42, 'gloss', { sz: 1.25 }, 20).cyl(0.13, 0.13, 0.005, '#a9c9de', 0, 0.44, -0.4, 'gloss', { sz: 1.25 }, 16);
    s.cyl(0.055, 0.055, 0.12, '#ffffff', -0.88, 0.7, -0.4, 'matte', { rz: Math.PI / 2 }, 12);
  },
  sink: (s) => {
    s.box(0.98, 0.09, 0.56, '#ffffff', 0, 0.8, -0.18, 'gloss').cyl(0.21, 0.21, 0.012, '#c3d8e2', 0, 0.885, -0.13, 'gloss', { sz: 0.75 }, 22).cyl(0.03, 0.03, 0.004, '#7d8592', 0, 0.898, -0.13, 'metal', undefined, 10);
    s.cyl(0.05, 0.065, 0.8, '#eef2f5', 0, 0, -0.26, 'gloss');
    tap(s, 0, 0.89, -0.37);
    s.cyl(0.032, 0.032, 0.12, '#e47aa8', 0.33, 0.89, -0.32, 'gloss', undefined, 10).cyl(0.01, 0.01, 0.05, '#ffffff', 0.33, 1.01, -0.32, 'gloss', undefined, 6);
  },
  floor_lamp: (s) => void s.cyl(0.17, 0.19, 0.035, '#6b4a38', 0, 0, 0, 'wood').cyl(0.016, 0.016, 1.45, '#b98a4a', 0, 0.03, 0, 'metal', undefined, 10).cyl(0.17, 0.27, 0.32, '#ffe6bd', 0, 1.4, 0, 'glow', undefined, 28),
};

/** Porta do reservado (peça à parte, que gira): dobradiça na origem, de frente para +Z. */
export const STALL_HINGE = { x: -0.45, z: 0.9 } as const;
export const stallDoor = (s: Shape): void => void s.box(0.9, 1.68, 0.04, '#c7d9e0', 0.45, 0.17, 0, 'gloss').box(0.03, 0.12, 0.05, STEEL, 0.79, 0.95, 0.04, 'metal');
/** Luzinha de livre (verde) ou ocupado (vermelha). */
export const stallLight = (s: Shape, busy: boolean): void => void s.slab(0.12, 0.045, 0.012, busy ? '#e0554f' : '#5fb074', 0.79, 1.14, 0.026, 'glow');

/** Giro (em torno da vertical) de um móvel: quem encosta numa parede olha para o meio da sala. */
export function furnitureYaw(f: Pick<FurniturePlacement, 'kind' | 'variant' | 'tx' | 'ty'>, rect: TileRect): number {
  switch (f.kind) {
    case 'desk_back':
    case 'office_chair':
      return Math.PI;
    case 'armchair':
    case 'cafe_chair':
    case 'sofa':
      return YAW[(f.variant ?? 'down') as keyof typeof YAW] ?? 0;
    case 'binder_shelf':
    case 'filing_cabinet':
    case 'printer': {
      const lx = f.tx - rect.x;
      if (f.ty - rect.y >= 10) return Math.PI;
      return lx <= 2 ? Math.PI / 2 : lx >= 13 ? -Math.PI / 2 : 0;
    }
    default:
      return 0;
  }
}

/** Centro do móvel, em tiles do prédio. */
export function furnitureCenter(f: Pick<FurniturePlacement, 'kind' | 'tx' | 'ty' | 'dx' | 'dy'>): { x: number; z: number } {
  const fp = FURNITURE[f.kind].footprint;
  return { x: f.tx + fp.w / 2 + (f.dx ?? 0) / TILE, z: f.ty + fp.h / 2 + (f.dy ?? 0) / TILE };
}

/** Desenha um móvel na origem de `s`. */
export function drawFurniture(s: Shape, f: FurniturePlacement, accent: string, seed: number): void {
  const make = MAKERS[f.kind];
  if (make) return make(s, { variant: f.variant, rnd: mulberry32(seed), accent });
  const fp = FURNITURE[f.kind].footprint;
  s.box(fp.w * 0.86, 0.7, Math.max(0.3, fp.h * 0.8), '#c9b79c', 0, 0, 0, 'wood');
}
