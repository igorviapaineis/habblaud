// Móveis do escritório em 3D. Cada um é desenhado com o centro do footprint na origem, a frente virada para +Z (sul) e
// 1 unidade = 1 tile. Quem não tem modelo aqui vira um bloco simples (a sala nunca fica com buraco).
import { type BufferGeometry, LatheGeometry, PlaneGeometry, TorusGeometry, Vector2, type Vector3 } from 'three';
import { FURNITURE, TILE, type FurnitureKind } from '../art/api';
import { mix } from '../art/core/color';
import type { FurniturePlacement, TileRect } from '../world/layout/types';
import { mulberry32 } from '../../../shared/hash';
import { tube } from './figure';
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

const WOOD: Record<string, string> = { wood: '#c39a6b', white: '#eeebe4', dark: '#6a4a36' };
const SEAT: Record<string, string> = { black: '#33363d', blue: '#3d5f8a', red: '#94483e', green: '#47705a', gray: '#767c85' };
const PUFF: Record<string, string> = { red: '#a8503f', blue: '#456a96', yellow: '#cf9f45', green: '#5b8462' };
const BOOKS = ['#8f3f36', '#2f4f73', '#c39a4a', '#3b6650', '#5e4468', '#cfc5b2', '#6f4c36', '#3c444f', '#a8623d', '#6d8ca1', '#e4ddcf', '#24303c'];
const FRAME = '#24262b';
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
    if (rnd() < 0.07 && x < x1 - 0.3) {
      // um enfeite no meio dos livros
      if (rnd() < 0.5) s.cyl(0.05, 0.075, 0.2, pick(rnd, ['#e8d9bd', '#6d8ca1', '#a8623d']), x + 0.13, y, z, 'gloss', undefined, 20);
      else s.box(0.17, 0.2, 0.03, FRAME, x + 0.13, y, z, 'matte').slab(0.13, 0.15, 0.004, '#e9e0cd', x + 0.13, y + 0.025, z + 0.016);
      x += 0.28;
      continue;
    }
    // coleção: alguns volumes iguais lado a lado
    const n = rnd() < 0.3 ? 3 + Math.floor(rnd() * 3) : 1;
    const [w, h, d, color] = [0.024 + rnd() * 0.034, maxH * (0.62 + rnd() * 0.3), 0.18 + rnd() * 0.05, pick(rnd, BOOKS)];
    const band = rnd() < 0.55 ? mix(color, '#f0dfb4', 0.6) : null;
    const lean = n === 1 && rnd() < 0.08 ? 0.13 : 0;
    for (let i = 0; i < n && x + w < x1; i++) {
      s.slab(w, h, d, color, x + w / 2, y, z + 0.1 - d / 2, 'matte', lean ? { rz: lean } : undefined);
      if (band && !lean) s.slab(w * 0.98, h * 0.1, 0.002, band, x + w / 2, y + h * 0.72, z + 0.101);
      x += w + 0.002;
    }
    if (lean) x += 0.03;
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
  const white = o.variant === 'white';
  const body = o.variant === 'dark' ? '#2f3238' : '#e6e3dc';
  const steel = o.variant === 'dark' ? FRAME : white ? '#c9ccd0' : '#3b3e45';
  s.box(1.94, 0.032, 0.94, top, 0, DESK_H - 0.032, 0, white ? 'matte' : 'wood', undefined, 0.008);
  // pés de aço em quadro, com travessa
  for (const x of [-0.9, 0.9]) {
    for (const z of [-0.41, 0.41]) s.box(0.05, DESK_H - 0.032, 0.05, steel, x, 0, z, 'metal', undefined, 0.006);
    s.box(0.05, 0.045, 0.8, steel, x, DESK_H - 0.078, 0, 'metal', undefined, 0.006).box(0.05, 0.03, 0.8, steel, x, 0.02, 0, 'metal', undefined, 0.006);
  }
  s.box(1.76, 0.05, 0.03, steel, 0, DESK_H - 0.085, -0.41, 'metal', undefined, 0.006).slab(1.1, 0.07, 0.12, '#3b3e45', -0.2, DESK_H - 0.16, -0.32, 'metal');
  // gaveteiro com rodízio
  s.box(0.4, 0.56, 0.58, body, 0.62, 0.05, 0.04, 'matte', undefined, 0.012);
  for (let i = 0; i < 3; i++) s.box(0.385, [0.24, 0.145, 0.145][i], 0.016, body, 0.62, [0.057, 0.303, 0.454][i], 0.335, 'matte', undefined, 0.005).slab(0.12, 0.008, 0.014, '#8d9299', 0.62, [0.272, 0.425, 0.576][i], 0.346, 'metal');
  for (const x of [0.46, 0.78]) for (const z of [-0.2, 0.28]) s.cyl(0.022, 0.022, 0.03, '#1c1d21', x, 0.01, z, 'gloss', { rz: Math.PI / 2 }, 10);
  // biombo de feltro da ilha, na cor da sala
  s.soft(1.86, 0.4, 0.04, mix(o.accent, '#8a8780', 0.62), 0, DESK_H - 0.02, -0.485, 'felt', undefined, { r: 0.018 });
  // monitor (a tela é uma malha à parte: muda com o que o agente faz)
  s.box(0.26, 0.012, 0.19, '#2b2d33', 0, DESK_H, -0.15, 'metal', undefined, 0.004).box(0.05, 0.34, 0.018, '#2b2d33', 0, DESK_H + 0.005, -0.166, 'metal', undefined, 0.005);
  s.box(SCREEN.w + 0.024, SCREEN.h + 0.034, 0.022, '#17181c', SCREEN.x, SCREEN.y - SCREEN.h / 2 - 0.022, SCREEN.z - 0.013, 'gloss', undefined, 0.006).soft(0.5, 0.3, 0.05, '#1d1f24', SCREEN.x, SCREEN.y - 0.15, SCREEN.z - 0.04, 'matte', undefined, { r: 0.02 });
  // teclado, mouse e o que cada um deixa na mesa
  const [shell, key] = white ? ['#d9dce0', '#f4f5f6'] : ['#26282d', '#3a3d44'];
  s.soft(0.8, 0.004, 0.32, '#3f434b', 0.08, DESK_H, 0.29, 'felt', undefined, { r: 0.0015 });
  s.box(0.44, 0.014, 0.14, shell, -0.04, DESK_H + 0.004, 0.3, 'matte', { rx: 0.03 }, 0.004);
  for (let r = 0; r < 4; r++) for (let k = 0; k < 14; k++) if (r < 3 || k < 3 || k > 8 || k === 5) s.slab(r === 3 && k === 5 ? 0.17 : 0.025, 0.006, 0.026, key, -0.24 + k * 0.0305, DESK_H + 0.019 - r * 0.0008, 0.252 + r * 0.031, 'matte');
  s.soft(0.062, 0.034, 0.105, shell, 0.29, DESK_H + 0.004, 0.31, 'matte', undefined, { r: 0.016 });
  mug(s, pick(o.rnd, [o.accent, '#f2f0ea', '#3d5f8a', '#a8503f']), 0.5, DESK_H, 0.1);
  papers(s, o.rnd, -0.66, DESK_H, 0.16);
  const extra = o.rnd();
  if (extra < 0.36) s.prop('lamp', -0.78, DESK_H, -0.2, { ry: 0.9, sx: 0.62 });
  else if (extra < 0.68) s.prop('aloe', -0.74, DESK_H, -0.22, { ry: extra * 40, sx: 1.05 });
  else {
    let y = DESK_H;
    for (let i = 0; i < 4; i++) {
      const h = 0.022 + o.rnd() * 0.02;
      const [w, turn, c] = [0.2 + o.rnd() * 0.05, (o.rnd() - 0.5) * 0.4, pick(o.rnd, BOOKS)];
      s.box(w, h, 0.16, c, -0.74, y, -0.22, 'matte', { ry: turn }, 0.004).slab(w - 0.012, h - 0.008, 0.164, '#efe9da', -0.738, y + 0.004, -0.22, 'matte', { ry: turn });
      y += h;
    }
  }
  if (o.rnd() < 0.5) s.box(0.17, 0.012, 0.23, '#33363d', 0.72, DESK_H, -0.18, 'leather', { ry: -0.2 }, 0.004);
};

/** Quanto a cadeira de escritório entra embaixo da mesa. */
export const TUCK = 0.12;

const chair: Maker = (s, o) => void s.at(0, 0, TUCK, 0, () => chairBody(s, o));

const chairBody: Maker = (s, o) => {
  const c = SEAT[o.variant ?? 'black'] ?? SEAT.black;
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const [x, z] = [Math.sin(a), Math.cos(a)];
    s.add(tube([[x * 0.03, 0.1, z * 0.03, 0.026, 0.02], [x * 0.16, 0.085, z * 0.16, 0.021, 0.015], [x * 0.29, 0.062, z * 0.29, 0.014, 0.01]], 8, { side: [z, 0, -x] }), '#3a3d44', 'metal', 0, 0, 0);
    for (const e of [-0.013, 0.013]) s.cyl(0.028, 0.028, 0.014, '#17181b', x * 0.29 + z * e, 0.021, z * 0.29 - x * e, 'gloss', { rx: 0, rz: Math.PI / 2, ry: a }, 12);
  }
  s.cyl(0.035, 0.04, 0.1, '#26282d', 0, 0.075, 0, 'gloss', undefined, 16).cyl(0.017, 0.017, 0.24, '#b9bdc4', 0, 0.16, 0, 'metal', undefined, 14).box(0.24, 0.045, 0.26, '#26282d', 0, 0.375, -0.02, 'matte', undefined, 0.015);
  // assento com a borda da frente caída e encosto curvo, com apoio na lombar
  s.soft(0.52, 0.095, 0.5, c, 0, 0.41, 0.01, 'fabric', undefined, { r: 0.042, puff: 0.012, warp: (v) => (v.y -= Math.max(0, v.z - 0.08) ** 2 * 0.55 + v.x ** 2 * -0.12) });
  const back = (v: Vector3) => {
    v.z += v.x ** 2 * 0.75 + Math.cos((v.y + 0.12) * 6) * 0.022 - v.y * 0.16;
    v.x *= 1 - Math.max(0, v.y) * 0.3;
  };
  s.soft(0.47, 0.6, 0.062, c, 0, 0.56, -0.27, 'fabric', undefined, { r: 0.03, puff: 0.008, warp: back });
  s.soft(0.36, 0.44, 0.03, '#26282d', 0, 0.6, -0.312, 'matte', undefined, { r: 0.014, warp: back });
  s.add(tube([[0, 0.4, -0.12, 0.03, 0.014], [0, 0.405, -0.27, 0.032, 0.014], [0, 0.5, -0.345, 0.034, 0.014], [0, 0.72, -0.345, 0.028, 0.012]], 8, { side: [1, 0, 0] }), '#26282d', 'matte', 0, 0, 0);
  for (const e of [-1, 1]) {
    s.add(tube([[e * 0.12, 0.4, -0.02, 0.022, 0.01], [e * 0.275, 0.405, -0.03, 0.022, 0.011], [e * 0.3, 0.47, -0.04, 0.022, 0.012], [e * 0.3, 0.635, -0.05, 0.02, 0.012]], 8, { side: [0, 0, 1] }), '#26282d', 'matte', 0, 0, 0);
    s.soft(0.07, 0.03, 0.25, '#2f3238', e * 0.3, 0.632, -0.03, 'matte', undefined, { r: 0.014 });
  }
};

const bookshelf: Maker = (s, o) => {
  s.at(0, 0, -0.24, 0, () => {
    const ys = shelving(s, 1.86, 2.02, 0.36, 5, '#b48a5e');
    for (const y of ys) bookRow(s, o.rnd, -0.86, 0.86, y, 0.03, 0.34);
    s.prop('calathea', 0.55, 2.08, 0, { ry: 1, sx: 0.62 }).cyl(0.1, 0.08, 0.13, '#e9e4da', 0.55, 2.06, 0, 'gloss', undefined, 24);
    s.box(0.4, 0.16, 0.26, '#b7a688', -0.45, 2.08, 0, 'fabric');
  });
};

const binders: Maker = (s, o) => {
  s.at(0, 0, -0.24, 0, () => {
    s.prop('cabinet', 0, 0, 0, { sx: 0.86 });
    // pastas e caixas nas prateleiras de cima
    const box = (w: number, h: number, c: string, x: number, y: number) => s.box(w, h, 0.24, c, x, y, 0, 'fabric', undefined, 0.008);
    box(0.26, 0.17, '#b7a688', -0.26, 1.24);
    box(0.24, 0.15, '#7f93a6', 0.05, 1.24);
    for (let i = 0; i < 6; i++) s.slab(0.055, 0.27, 0.22, pick(o.rnd, ['#33475f', '#8f4a37', '#3f5e4c', '#33475f']), -0.3 + i * 0.06, 0.86, 0).slab(0.034, 0.08, 0.002, '#f2efe6', -0.3 + i * 0.06, 0.99, 0.111);
    s.prop('aloe', 0.28, 0.86, 0, { sx: 1.1, ry: 2 });
  });
};

const tallPlant: Maker = (s, o) => {
  const turn = o.rnd() * 6.28;
  if (o.variant === 'palm') {
    planter(s, 0.24, 0.4, '#e9e4da');
    s.prop('pachira', 0, 0.36, 0, { ry: turn, sx: 0.78 });
  } else if (o.variant === 'monstera') s.prop('philodendron', 0, 0, 0, { ry: turn, sx: 1.42 });
  else if (o.variant === 'bonsai') {
    s.box(0.5, 0.42, 0.5, '#7a5a42', 0, 0, 0, 'wood');
    s.prop('ficus', 0, 0.42, 0, { ry: turn, sx: 0.68 });
  } else s.prop('ficus', 0, 0, 0, { ry: turn, sx: 1.16 });
};

const smallPlant: Maker = (s, o) => {
  const turn = o.rnd() * 6.28;
  if (o.variant === 'succulent') s.prop('aloe', 0, 0, 0, { ry: turn, sx: 1.7 });
  else if (o.variant === 'flower') s.prop('philodendron', 0, 0, 0, { ry: turn, sx: 0.58 });
  else {
    planter(s, 0.17, 0.24, pick(o.rnd, ['#a8623d', '#e9e4da', '#6d8ca1']));
    s.prop('calathea', 0, 0.2, 0, { ry: turn, sx: 0.95 });
  }
};

/** Vaso de cerâmica com terra. */
function planter(s: Shape, r: number, h: number, color: string): void {
  s.add(new LatheGeometry([[0, 0], [r * 0.7, 0], [r * 0.78, 0.015], [r * 0.94, h * 0.55], [r, h * 0.97], [r * 0.985, h], [r * 0.93, h], [r * 0.9, h * 0.9], [0, h * 0.9]].map(([x, y]) => new Vector2(x, y)), 36), color, 'gloss', 0, 0, 0);
  s.cyl(r * 0.89, r * 0.89, 0.02, '#3a2a20', 0, h * 0.89, 0, 'pile', undefined, 24);
}

const armchair: Maker = (s, o) => void (o.rnd() < 0.5 ? s.prop('armchair', 0, 0, 0, { sx: 0.88 }) : s.prop('lounge', 0, 0, 0, { sx: 0.82 }));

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
    const wave = o.rnd() * 6;
    const g = new LatheGeometry([[0, 0], [0.3, 0], [0.4, 0.05], [0.44, 0.14], [0.42, 0.24], [0.34, 0.34], [0.22, 0.43], [0.1, 0.485], [0, 0.49]].map(([x, y]) => new Vector2(x, y)), 40);
    // gomos e dobras do pano, e o fundo onde se senta
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const a = Math.atan2(z, x);
      const k = 1 + (Math.abs(Math.sin(a * 3 + wave)) ** 0.5 - 0.8) * 0.06 + Math.sin(a * 9 + y * 30) * 0.008;
      p.setXYZ(i, x * k, y - Math.max(0, 0.3 - Math.hypot(x, z - 0.12)) * 0.32, z * k);
    }
    g.computeVertexNormals();
    s.add(g, c, 'fabric', 0, 0, 0, { rx: 0.1 });
  },
  coffee_table: (s, o) => {
    s.prop('coffee', 0, 0, 0, { ry: Math.PI / 2, sx: 1.15 });
    const y = 0.45;
    papers(s, o.rnd, -0.36, y, 0.02);
    s.box(0.22, 0.018, 0.28, '#33475f', 0.34, y, 0.02, 'gloss', { ry: 0.3 }, 0.004).box(0.2, 0.016, 0.26, '#c39a4a', 0.35, y + 0.018, 0, 'gloss', { ry: -0.1 }, 0.004);
    mug(s, '#f2f0ea', -0.04, y, 0.14);
    s.prop('aloe', 0.06, y, -0.12, { sx: 0.9 });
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
    s.add(new LatheGeometry([[0, 0], [0.18, 0], [0.205, 0.015], [0.212, 0.045], [0.195, 0.075], [0.12, 0.09], [0, 0.092]].map(([x, y]) => new Vector2(x, y)), 32), mix(o.accent, '#5a5650', 0.6), 'leather', 0, 0.44, 0);
    for (let i = 0; i < 4; i++) {
      const [x, z] = [Math.sin(i * 1.571 + 0.785), Math.cos(i * 1.571 + 0.785)];
      s.add(tube([[x * 0.13, 0.45, z * 0.13, 0.017, 0.017], [x * 0.2, 0, z * 0.2, 0.011, 0.011]], 10, { side: [z, 0, -x] }), '#b48a5e', 'wood', 0, 0, 0);
    }
    s.add(new TorusGeometry(0.172, 0.007, 8, 32), '#8d9299', 'metal', 0, 0.17, 0, { rx: Math.PI / 2 });
  },
  trash_bin: (s) => void s.cyl(0.17, 0.13, 0.38, '#7f8a99', 0, 0, 0, 'metal').ball(0.07, '#ffffff', 0.04, 0.37, 0.02, 'matte', undefined, 7).ball(0.06, '#f3efe4', -0.05, 0.37, -0.03, 'matte', undefined, 7),
  printer: (s, o) => {
    s.box(0.78, 0.56, 0.62, '#d9c3a3', 0, 0, -0.12, 'wood').box(0.34, 0.44, 0.02, '#f1e6d2', -0.185, 0.06, 0.195, 'wood').box(0.34, 0.44, 0.02, '#f1e6d2', 0.185, 0.06, 0.195, 'wood');
    s.box(0.62, 0.3, 0.5, '#eceef1', 0, 0.56, -0.13, 'gloss', undefined, 0.05).box(0.48, 0.05, 0.3, '#3a3f4a', 0, 0.6, 0.08, 'gloss').box(0.16, 0.02, 0.08, '#5b8fe0', 0.18, 0.86, 0.02, 'gloss');
    papers(s, o.rnd, 0, 0.65, 0.12);
  },
  filing_cabinet: (s) => {
    s.box(0.52, 1.12, 0.6, '#5d636c', 0, 0, -0.15, 'matte', undefined, 0.01);
    for (let i = 0; i < 4; i++) s.box(0.49, 0.255, 0.018, '#6a717b', 0, 0.035 + i * 0.268, 0.15, 'matte', undefined, 0.006).box(0.15, 0.016, 0.024, '#c4c8ce', 0, 0.2 + i * 0.268, 0.168, 'metal', undefined, 0.004).slab(0.08, 0.035, 0.002, '#f2efe6', 0, 0.235 + i * 0.268, 0.16);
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
    const c = '#5d6b7a';
    s.soft(2.6, 0.2, 0.84, mix(c, '#1a2433', 0.12), 0, 0.13, -0.02, 'fabric', undefined, { r: 0.05 });
    s.soft(2.62, 0.62, 0.24, c, 0, 0.16, -0.37, 'fabric', { rx: -0.08 }, { r: 0.09 });
    for (const x of [-1.32, 1.32]) s.soft(0.22, 0.5, 0.88, c, x, 0.13, -0.01, 'fabric', undefined, { r: 0.085, puff: 0.01 });
    for (let i = 0; i < 3; i++) s.soft(0.805, 0.17, 0.66, c, (i - 1) * 0.81, 0.295, 0.07, 'fabric', undefined, { r: 0.055, puff: 0.03 }).soft(0.8, 0.42, 0.18, c, (i - 1) * 0.81, 0.43, -0.22, 'fabric', { rx: -0.2 }, { r: 0.07, puff: 0.035 });
    s.soft(0.42, 0.4, 0.14, '#cf9f45', -0.98, 0.47, -0.05, 'felt', { rx: -0.35, rz: 0.12 }, { r: 0.06, puff: 0.04 }).soft(0.42, 0.4, 0.14, '#a8503f', 0.98, 0.47, -0.05, 'felt', { rx: -0.35, rz: -0.1 }, { r: 0.06, puff: 0.04 });
    for (const x of [-1.22, 1.22]) for (const z of [-0.34, 0.32]) s.cyl(0.024, 0.016, 0.14, '#7a5a42', x, 0, z, 'wood', undefined, 14);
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
  floor_lamp: (s) => {
    s.cyl(0.15, 0.155, 0.022, FRAME, 0, 0, 0, 'metal', undefined, 36).cyl(0.009, 0.011, 1.5, FRAME, 0, 0.02, 0, 'metal', undefined, 12);
    // cúpula de linho, aberta em cima e embaixo
    s.add(new LatheGeometry([[0.255, 0], [0.19, 0.3], [0.185, 0.3], [0.25, 0]].map(([x, y]) => new Vector2(x, y)), 40), '#f6dfb8', 'glow', 0, 1.38, 0);
  },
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
