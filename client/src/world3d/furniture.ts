// Móveis do escritório em 3D. Cada um é desenhado com o centro do footprint na origem, a frente virada para +Z (sul) e
// 1 unidade = 1 tile. Quem não tem modelo aqui vira um bloco simples (a sala nunca fica com buraco).
import { ExtrudeGeometry, LatheGeometry, Shape as Shape2, TorusGeometry, Vector2, type Vector3 } from 'three';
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
const CREAM = '#f4ede0';
const STEEL = '#aeb4bd';

const pick = <T,>(rnd: () => number, list: readonly T[]): T => list[Math.floor(rnd() * list.length) % list.length];

const mug = (s: Shape, color: string, x: number, y: number, z: number): void => {
  s.cyl(0.042, 0.036, 0.095, color, x, y, z, 'gloss');
  s.cyl(0.036, 0.036, 0.004, '#4a2c1a', x, y + 0.093, z);
  s.add(new TorusGeometry(0.026, 0.008, 6, 12), color, 'gloss', x + 0.05, y + 0.05, z);
};

const laptop = (s: Shape, x: number, y: number, z: number, ry: number): void => {
  s.at(x, y, z, ry, () => {
    s.box(0.36, 0.014, 0.25, '#a9adb3', 0, 0, 0, 'metal', undefined, 0.005).slab(0.3, 0.002, 0.1, '#1d1f24', 0, 0.014, -0.045).slab(0.11, 0.0015, 0.07, '#989ca3', 0, 0.014, 0.075);
    s.at(0, 0.012, -0.125, 0, () => {
      s.box(0.36, 0.235, 0.008, '#a9adb3', 0, 0, 0, 'metal', { rx: -0.28 }, 0.003).slab(0.342, 0.214, 0.002, '#10141c', 0, 0.012, 0.007, 'gloss', { rx: -0.28 });
      // texto na tela
      [0.2, 0.13, 0.24, 0.17, 0.09, 0.21].forEach((w, i) => s.slab(w, 0.008, 0.001, ['#7fb4e6', '#d8dde6', '#8fd0a0', '#e0b070'][i % 4], -0.14 + w / 2 + (i % 3) * 0.018, 0.185 - i * 0.026, 0.0105 - (0.185 - i * 0.026) * 0.04, 'glow', { rx: -0.28 }));
    });
  });
};

const COUNTER_H = 0.92;
const CABINET = '#4f5f59';
const BRASS = '#b89a62';
/** Porta ou frente de gaveta com moldura. */
const front = (s: Shape, w: number, h: number, x: number, y: number, z: number, color = CABINET): void => {
  const edge = Math.min(0.055, h * 0.24);
  s.slab(w, h, 0.012, mix(color, '#101312', 0.12), x, y, z, 'matte');
  for (const e of [-1, 1]) s.box(edge, h, 0.022, color, x + (e * (w - edge)) / 2, y, z + 0.004, 'matte', undefined, 0.004).box(w - edge * 2, edge, 0.021, color, x, e < 0 ? y : y + h - edge, z + 0.004, 'matte', undefined, 0.004);
};
/** Módulo de bancada: encosta no vizinho, sem fresta. `hole`: o tampo abre para a cuba. */
const counter = (s: Shape, drawers: boolean, hole = false): void => {
  s.slab(1, 0.1, 0.56, '#1f2221', 0, 0, -0.14).slab(1, COUNTER_H - 0.14, 0.64, CABINET, 0, 0.1, -0.12, 'matte');
  const stone = '#e6e2d8';
  if (hole) {
    s.slab(1.002, 0.04, 0.2, stone, 0, COUNTER_H - 0.04, -0.38, 'gloss').slab(1.002, 0.04, 0.14, stone, 0, COUNTER_H - 0.04, 0.2, 'gloss');
    for (const x of [-0.4, 0.4]) s.slab(0.202, 0.04, 0.42, stone, x, COUNTER_H - 0.04, -0.075, 'gloss');
  } else s.box(1.002, 0.04, 0.75, stone, 0, COUNTER_H - 0.04, -0.105, 'gloss', undefined, 0.006);
  const pull = (x: number, y: number, w: number, h: number) => s.box(w, h, 0.012, BRASS, x, y, 0.236, 'metal', undefined, 0.004);
  if (drawers)
    for (let i = 0; i < 3; i++) {
      front(s, 0.97, 0.235, 0, 0.115 + i * 0.253, 0.203);
      pull(0, 0.225 + i * 0.253, 0.2, 0.014);
    }
  else
    for (const x of [-0.243, 0.243]) {
      front(s, 0.478, 0.74, x, 0.115, 0.203);
      pull(x * 0.28, 0.6, 0.014, 0.17);
    }
};

/** Torneira pescoço de ganso, com o bico para +Z. */
const tap = (s: Shape, x: number, y: number, z: number): void => {
  s.cyl(0.024, 0.027, 0.02, STEEL, x, y, z, 'metal', undefined, 16);
  s.add(tube([[x, y, z, 0.014, 0.014], [x, y + 0.2, z, 0.012, 0.012], [x, y + 0.275, z + 0.04, 0.012, 0.012], [x, y + 0.275, z + 0.11, 0.012, 0.012], [x, y + 0.2, z + 0.145, 0.012, 0.012]], 10, { side: [1, 0, 0] }), STEEL, 'metal', 0, 0, 0);
  s.box(0.07, 0.012, 0.014, STEEL, x + 0.045, y + 0.05, z, 'metal', { rz: 0.3 }, 0.004);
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
    s.add(new LatheGeometry([[0, 0], [0.38, 0], [0.425, 0.016], [0.425, 0.026], [0.415, 0.032], [0, 0.032]].map(([x, y]) => new Vector2(x, y)), 48), '#c39a6b', 'wood', 0, 0.688, 0);
    s.add(new LatheGeometry([[0, 0], [0.24, 0], [0.24, 0.012], [0.08, 0.035], [0.03, 0.09], [0.027, 0.62], [0.09, 0.69], [0, 0.69]].map(([x, y]) => new Vector2(x, y)), 32), '#25272b', 'metal', 0, 0, 0);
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
  trash_bin: (s) => {
    s.add(new LatheGeometry([[0, 0], [0.13, 0], [0.165, 0.38], [0.172, 0.385], [0.165, 0.392], [0.156, 0.38], [0.125, 0.03], [0, 0.03]].map(([x, y]) => new Vector2(x, y)), 28), '#3c4047', 'metal', 0, 0, 0);
    s.cyl(0.148, 0.13, 0.17, '#d9dcd9', 0, 0.13, 0, 'fabric', undefined, 20);
    for (const [x, z, r] of [[0.05, 0.02, 0.06], [-0.05, -0.03, 0.055], [0, 0.07, 0.045]]) s.soft(r * 1.7, r * 1.4, r * 1.6, '#f3f1ea', x, 0.27, z, 'matte', { ry: x * 30, rz: z * 8 }, { r: r * 0.5, puff: 0.012 });
  },
  printer: (s, o) => {
    const [shell, dark] = ['#e3e4e2', '#2c2f35'];
    // copiadora de chão: gavetas de papel, vão de saída, vidro e painel
    s.box(0.68, 0.62, 0.6, shell, 0, 0.04, -0.12, 'matte', undefined, 0.02).slab(0.6, 0.05, 0.52, dark, 0, 0, -0.12);
    for (let i = 0; i < 3; i++) s.box(0.62, 0.17, 0.02, mix(shell, '#8d9299', 0.14), 0, 0.075 + i * 0.19, 0.18, 'matte', undefined, 0.006).slab(0.22, 0.022, 0.006, dark, 0, 0.19 + i * 0.19, 0.192).slab(0.05, 0.03, 0.003, '#f7f7f5', 0.25, 0.1 + i * 0.19, 0.191);
    s.slab(0.6, 0.16, 0.5, '#1d1f24', 0, 0.66, -0.15).slab(0.5, 0.012, 0.42, mix(shell, dark, 0.3), 0.02, 0.665, -0.06);
    for (const x of [-0.31, 0.29]) s.box(x < 0 ? 0.06 : 0.1, 0.18, 0.58, shell, x, 0.65, -0.12, 'matte', undefined, 0.012);
    s.box(0.68, 0.12, 0.6, shell, 0, 0.82, -0.12, 'matte', undefined, 0.02).box(0.6, 0.07, 0.5, mix(shell, '#ffffff', 0.4), -0.02, 0.94, -0.16, 'matte', undefined, 0.02).box(0.4, 0.035, 0.3, '#caccca', -0.06, 1.005, -0.18, 'matte', undefined, 0.012);
    s.at(0.16, 0.93, 0.16, 0, () => void s.box(0.3, 0.025, 0.16, dark, 0, 0, 0, 'gloss', { rx: 0.35 }, 0.008).slab(0.16, 0.003, 0.1, '#7fb4e6', -0.05, 0.027, 0, 'glow', { rx: 0.35 }).ball(0.014, '#57b06a', 0.1, 0.024, 0.02, 'glow', undefined, 8));
    papers(s, o.rnd, 0, 0.678, -0.02);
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
    s.box(0.34, 0.98, 0.34, '#eceeee', 0, 0.01, -0.18, 'matte', undefined, 0.035).box(0.26, 0.26, 0.02, '#23262b', 0, 0.64, -0.012, 'gloss', undefined, 0.01).box(0.24, 0.02, 0.09, '#8d9299', 0, 0.63, 0.03, 'metal', undefined, 0.006);
    for (const [x, c] of [[-0.06, '#3f7fd8'], [0.06, '#d0483f']] as const) s.box(0.035, 0.05, 0.05, '#f4f5f5', x, 0.79, 0.02, 'gloss', undefined, 0.008).box(0.03, 0.012, 0.03, c, x, 0.84, 0.025, 'gloss', undefined, 0.004);
    s.box(0.26, 0.4, 0.01, '#dfe2e2', 0, 0.12, -0.008, 'matte', undefined, 0.004);
    // garrafão com os anéis moldados
    const rings = [[0, 0], [0.05, 0], [0.055, 0.06], [0.13, 0.12], [0.14, 0.15], [0.132, 0.19], [0.14, 0.22], [0.14, 0.27], [0.132, 0.3], [0.14, 0.33], [0.14, 0.4], [0.12, 0.43], [0, 0.435]];
    s.add(new LatheGeometry(rings.map(([x, y]) => new Vector2(x, y)), 32), '#8fc3e2', 'gloss', 0, 0.97, -0.18);
    s.cyl(0.04, 0.03, 0.34, '#f6f7f7', 0.21, 0.55, -0.14, 'matte', undefined, 14);
  },
  counter: (s, o) => {
    counter(s, o.variant === 'drawers');
    s.cyl(0.1, 0.07, 0.06, CREAM, -0.2, COUNTER_H, -0.18, 'gloss');
    for (let i = 0; i < 4; i++) s.ball(0.045, pick(o.rnd, ['#d3604f', '#e5b34c', '#7fb35a']), -0.2 + Math.cos(i * 1.6) * 0.05, COUNTER_H + 0.07, -0.18 + Math.sin(i * 1.6) * 0.05, 'gloss', undefined, 8);
    s.cyl(0.05, 0.05, 0.2, pick(o.rnd, ['#c9713f', '#6f9bb8', '#5d9467']), 0.24, COUNTER_H, -0.26, 'gloss').cyl(0.052, 0.052, 0.03, '#8a5a3c', 0.24, COUNTER_H + 0.2, -0.26, 'wood');
  },
  counter_sink: (s) => {
    counter(s, false, true);
    const y = COUNTER_H;
    // cuba de inox funda, de verdade
    s.slab(0.6, 0.01, 0.42, '#8a9097', 0, y - 0.19, -0.075, 'metal');
    for (const x of [-0.297, 0.297]) s.slab(0.008, 0.19, 0.42, '#a3a9b0', x, y - 0.19, -0.075, 'metal');
    for (const z of [-0.283, 0.133]) s.slab(0.6, 0.19, 0.008, '#a3a9b0', 0, y - 0.19, z, 'metal');
    s.cyl(0.04, 0.04, 0.004, '#3b3f45', 0, y - 0.18, -0.075, 'metal', undefined, 16);
    tap(s, 0, y, -0.33);
    s.cyl(0.03, 0.032, 0.13, '#6f8f5a', 0.38, y, -0.32, 'gloss', undefined, 16).cyl(0.008, 0.008, 0.05, '#f2f0ea', 0.38, y + 0.13, -0.32, 'gloss', undefined, 8).soft(0.1, 0.03, 0.07, '#d9b451', 0.4, y, -0.16, 'pile', undefined, { r: 0.01 });
    for (let i = 0; i < 4; i++) s.add(new LatheGeometry([[0, 0], [0.05, 0], [0.095, 0.014], [0.09, 0.017], [0, 0.006]].map(([a, b]) => new Vector2(a, b)), 24), '#f4f2ec', 'gloss', -0.4 + i * 0.022, y + 0.095, -0.3, { rz: 1.35 });
  },
  coffee_machine: (s) => {
    counter(s, true);
    const y = COUNTER_H;
    const inox = '#b4b8bd';
    // máquina de espresso de dois grupos
    for (const x of [-0.27, 0.27]) for (const z of [-0.38, -0.04]) s.cyl(0.018, 0.022, 0.035, '#1d1f22', x, y, z, 'matte', undefined, 12);
    s.box(0.68, 0.07, 0.48, inox, 0, y + 0.035, -0.2, 'metal', undefined, 0.012).slab(0.6, 0.004, 0.22, '#2b2e33', 0, y + 0.105, -0.07, 'metal');
    for (let i = 0; i < 12; i++) s.slab(0.02, 0.005, 0.2, inox, -0.275 + i * 0.05, y + 0.108, -0.07, 'metal');
    s.box(0.64, 0.3, 0.2, '#24272c', 0, y + 0.1, -0.33, 'gloss', undefined, 0.01).box(0.7, 0.17, 0.46, '#7a2f2a', 0, y + 0.32, -0.21, 'gloss', undefined, 0.03).box(0.64, 0.045, 0.02, inox, 0, y + 0.345, 0.018, 'metal', undefined, 0.006);
    for (const x of [-0.15, 0.15]) {
      s.cyl(0.045, 0.05, 0.05, inox, x, y + 0.275, -0.1, 'metal', undefined, 20).cyl(0.04, 0.03, 0.03, '#8d9299', x, y + 0.247, -0.1, 'metal', undefined, 18);
      s.add(tube([[x, y + 0.262, -0.07, 0.012, 0.012], [x, y + 0.255, 0.03, 0.015, 0.013], [x, y + 0.245, 0.09, 0.014, 0.012]], 8), '#1d1f22', 'matte', 0, 0, 0);
    }
    for (const x of [-0.32, 0.32]) s.add(tube([[x, y + 0.34, 0.02, 0.008, 0.008], [x, y + 0.29, 0.05, 0.008, 0.008], [x * 0.94, y + 0.15, 0.045, 0.006, 0.006]], 8), inox, 'metal', 0, 0, 0);
    for (let i = 0; i < 4; i++) s.cyl(0.011, 0.011, 0.008, i ? '#dfe2e6' : '#ffb45a', -0.09 + i * 0.06, y + 0.4, 0.02, i ? 'metal' : 'glow', { rx: Math.PI / 2 }, 10);
    mug(s, '#f6f4ee', 0.15, y + 0.112, -0.09);
    for (let i = 0; i < 9; i++) s.cyl(0.036, 0.026, 0.055, '#f4f2ec', -0.25 + (i % 5) * 0.085, y + 0.49, -0.3 + Math.floor(i / 5) * 0.09, 'gloss', undefined, 14);
    // moedor
    s.cyl(0.055, 0.06, 0.2, '#24272c', 0.43, y, -0.3, 'gloss', undefined, 18).cyl(0.065, 0.035, 0.12, '#5a3a26', 0.43, y + 0.2, -0.3, 'gloss', undefined, 18).cyl(0.067, 0.067, 0.015, '#24272c', 0.43, y + 0.32, -0.3, 'gloss', undefined, 18);
  },
  microwave: (s) => {
    counter(s, false);
    const y = COUNTER_H + 0.012;
    s.box(0.56, 0.31, 0.38, '#b4b8bd', 0, y, -0.2, 'metal', undefined, 0.012).box(0.4, 0.27, 0.014, '#15171b', -0.07, y + 0.02, -0.008, 'gloss', undefined, 0.006).slab(0.31, 0.19, 0.002, '#2a2d33', -0.07, y + 0.06, 0.0005, 'gloss');
    s.add(tube([[0.105, y + 0.05, 0.005, 0.008, 0.008], [0.105, y + 0.07, 0.03, 0.008, 0.008], [0.105, y + 0.24, 0.03, 0.008, 0.008], [0.105, y + 0.26, 0.005, 0.008, 0.008]], 8, { side: [1, 0, 0] }), '#d5d8dc', 'metal', 0, 0, 0);
    s.box(0.12, 0.27, 0.014, '#1d2025', 0.2, y + 0.02, -0.008, 'gloss', undefined, 0.006).slab(0.08, 0.03, 0.003, '#8ff0a4', 0.2, y + 0.235, 0, 'glow');
    for (let i = 0; i < 9; i++) s.slab(0.022, 0.016, 0.002, '#8d9299', 0.172 + (i % 3) * 0.028, y + 0.09 + Math.floor(i / 3) * 0.03, 0);
    s.cyl(0.02, 0.02, 0.012, '#c5c9ce', 0.2, y + 0.055, 0.004, 'metal', { rx: Math.PI / 2 }, 16);
    s.cyl(0.05, 0.055, 0.17, '#d8d2c4', 0.41, y - 0.012, -0.28, 'gloss', undefined, 20).cyl(0.052, 0.052, 0.02, '#a97f55', 0.41, y + 0.158, -0.28, 'wood', undefined, 20);
  },
  fridge: (s) => {
    const inox = '#b9bdc2';
    s.slab(0.84, 0.08, 0.6, '#1d1f22', 0, 0, -0.14).box(0.88, 1.84, 0.62, '#54585e', 0, 0.07, -0.14, 'matte', undefined, 0.01);
    // duas portas em cima e o gavetão do congelador
    for (const e of [-1, 1]) {
      s.box(0.434, 1.17, 0.055, inox, e * 0.22, 0.73, 0.2, 'metal', undefined, 0.014);
      s.add(tube([[e * 0.045, 0.88, 0.225, 0.011, 0.011], [e * 0.045, 0.9, 0.268, 0.011, 0.011], [e * 0.045, 1.6, 0.268, 0.011, 0.011], [e * 0.045, 1.62, 0.225, 0.011, 0.011]], 10, { side: [1, 0, 0] }), '#dfe2e5', 'metal', 0, 0, 0);
    }
    s.box(0.874, 0.61, 0.055, inox, 0, 0.1, 0.2, 'metal', undefined, 0.014);
    s.add(tube([[-0.32, 0.62, 0.225, 0.011, 0.011], [-0.3, 0.62, 0.268, 0.011, 0.011], [0.3, 0.62, 0.268, 0.011, 0.011], [0.32, 0.62, 0.225, 0.011, 0.011]], 10, { side: [0, 1, 0] }), '#dfe2e5', 'metal', 0, 0, 0);
    s.box(0.19, 0.3, 0.012, '#17191d', -0.27, 1.2, 0.225, 'gloss', undefined, 0.008).slab(0.1, 0.025, 0.003, '#8fd0ff', -0.27, 1.45, 0.232, 'glow').slab(0.13, 0.13, 0.004, '#2e3238', -0.27, 1.22, 0.231, 'metal');
    s.slab(0.13, 0.17, 0.003, '#f4e7a4', 0.27, 1.36, 0.229).slab(0.11, 0.14, 0.003, '#f2f0ea', 0.2, 1.2, 0.23, 'matte', { rz: 0.1 }).cyl(0.014, 0.014, 0.008, '#b8433b', 0.27, 1.51, 0.23, 'gloss', { rx: Math.PI / 2 }, 12).cyl(0.014, 0.014, 0.008, '#35586f', 0.2, 1.325, 0.23, 'gloss', { rx: Math.PI / 2 }, 12);
  },
  vending_machine: (s, o) => {
    const c = '#8f2a2c';
    s.slab(0.84, 0.06, 0.62, '#17181b', 0, 0, -0.12);
    // caixa aberta na vitrine: laterais, fundo e a coluna do painel
    s.box(0.05, 1.86, 0.7, c, -0.43, 0.05, -0.12, 'gloss', undefined, 0.012).box(0.25, 1.86, 0.7, c, 0.33, 0.05, -0.12, 'gloss', undefined, 0.012).box(0.9, 0.17, 0.7, c, 0, 1.75, -0.12, 'gloss', undefined, 0.015).box(0.66, 0.42, 0.7, c, -0.1, 0.05, -0.12, 'gloss', undefined, 0.012);
    s.slab(0.62, 1.29, 0.02, '#e9e6df', -0.1, 0.46, -0.44).slab(0.6, 0.02, 0.03, '#fff3d8', -0.1, 1.72, 0.15, 'glow');
    const snacks = ['#c8453d', '#e2a93b', '#35619b', '#4c8a56', '#d4742f', '#6c4a94', '#e4dfd2'];
    for (let r = 0; r < 5; r++) {
      const y = 0.5 + r * 0.245;
      s.slab(0.61, 0.014, 0.52, '#b9bdc2', -0.1, y, -0.13, 'metal').slab(0.61, 0.03, 0.008, '#f4f3ee', -0.1, y - 0.012, 0.135);
      for (let k = 0; k < 5; k++) {
        const [color, x] = [pick(o.rnd, snacks), -0.34 + k * 0.12];
        if (r < 2) s.cyl(0.036, 0.036, 0.13, color, x, y + 0.014, 0.06, 'metal', undefined, 14).cyl(0.032, 0.036, 0.012, '#d5d8dc', x, y + 0.144, 0.06, 'metal', undefined, 14);
        else s.soft(0.095, 0.16, 0.045, color, x, y + 0.014, 0.06, 'gloss', { rx: -0.08 }, { r: 0.012, puff: 0.014 }).slab(0.06, 0.05, 0.002, '#f7f1df', x, y + 0.07, 0.096, 'matte', { rx: -0.08 });
      }
    }
    s.slab(0.62, 1.29, 0.01, '#cfe9f4', -0.1, 0.46, 0.21, 'glass');
    s.box(0.18, 0.5, 0.014, '#17191d', 0.33, 1.02, 0.232, 'gloss', undefined, 0.006).slab(0.12, 0.05, 0.004, '#8fd0ff', 0.33, 1.44, 0.239, 'glow');
    for (let i = 0; i < 12; i++) s.box(0.026, 0.026, 0.008, '#cfd3d8', 0.295 + (i % 3) * 0.035, 1.22 + Math.floor(i / 3) * 0.04, 0.239, 'metal', undefined, 0.004);
    s.slab(0.012, 0.05, 0.006, '#c5c9ce', 0.33, 1.1, 0.24, 'metal').box(0.46, 0.15, 0.02, '#17191d', -0.1, 0.17, 0.225, 'gloss', undefined, 0.008).slab(0.5, 0.06, 0.004, '#f4f0e4', -0.1, 1.81, 0.232);
  },
  cafe_chair: (s) => {
    // assento e encosto de compensado curvado
    s.soft(0.42, 0.018, 0.41, '#b98a58', 0, 0.445, 0.01, 'wood', undefined, { r: 0.008, warp: (v) => (v.y += v.x ** 2 * 0.45 + Math.max(0, -v.z - 0.08) ** 2 * 1.6 - Math.max(0, v.z - 0.1) ** 2 * 0.9) });
    s.soft(0.4, 0.22, 0.016, '#b98a58', 0, 0.68, -0.215, 'wood', { rx: -0.16 }, { r: 0.007, warp: (v) => (v.z += v.x ** 2 * 1.1) });
    for (const e of [-1, 1]) {
      s.add(tube([[e * 0.15, 0.44, 0.13, 0.011, 0.011], [e * 0.19, 0, 0.19, 0.01, 0.01]], 8), '#26282d', 'metal', 0, 0, 0);
      s.add(tube([[e * 0.19, 0, -0.23, 0.01, 0.01], [e * 0.15, 0.42, -0.15, 0.011, 0.011], [e * 0.15, 0.5, -0.17, 0.011, 0.011], [e * 0.15, 0.86, -0.23, 0.01, 0.01]], 8), '#26282d', 'metal', 0, 0, 0);
      s.add(tube([[e * 0.15, 0.435, -0.15, 0.009, 0.009], [e * 0.15, 0.435, 0.14, 0.009, 0.009]], 8), '#26282d', 'metal', 0, 0, 0);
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
    for (const z of [-0.165, -0.055, 0.055, 0.165]) s.box(1.75, 0.036, 0.095, '#b98a58', 0, 0.424, z, 'wood', undefined, 0.01);
    for (const x of [-0.66, 0.66]) {
      s.add(tube([[x, 0, 0.2, 0.02, 0.012], [x, 0.405, 0.2, 0.02, 0.012], [x, 0.412, -0.2, 0.02, 0.012], [x, 0, -0.2, 0.02, 0.012], [x, 0.006, 0.2, 0.02, 0.012]], 8, { side: [1, 0, 0] }), '#26282d', 'metal', 0, 0, 0);
    }
  },
  reception_desk: (s, o) => {
    const walnut = '#7d5436';
    s.slab(2.8, 0.08, 0.1, '#1d1f22', 0, 0, 0.3).box(2.9, 0.92, 0.12, mix(walnut, '#1a120c', 0.35), 0, 0.07, 0.31, 'wood', undefined, 0.006);
    // frente ripada, com a luz por trás do tampo e a base de pedra
    for (let i = 0; i < 40; i++) s.box(0.045, 0.72, 0.03, walnut, -1.4 + i * 0.0718, 0.22, 0.385, 'wood', undefined, 0.006);
    s.box(2.92, 0.14, 0.045, '#d9d4c8', 0, 0.07, 0.385, 'gloss', undefined, 0.006).slab(2.84, 0.018, 0.012, '#ffdca0', 0, 0.955, 0.378, 'glow');
    s.box(3, 0.05, 0.38, '#e9e5db', 0, 0.98, 0.26, 'gloss', undefined, 0.01).box(2.84, 0.035, 0.62, '#b98a58', 0, 0.72, -0.06, 'wood', undefined, 0.008);
    for (const x of [-1.45, 1.45]) s.box(0.07, 0.98, 0.76, walnut, x, 0, -0.02, 'wood', undefined, 0.006).box(0.09, 0.05, 0.42, '#e9e5db', x, 0.98, -0.12, 'gloss', undefined, 0.01);
    laptop(s, -0.55, 0.755, -0.08, Math.PI);
    s.add(new LatheGeometry([[0, 0], [0.062, 0], [0.062, 0.008], [0.05, 0.012], [0.048, 0.03], [0.034, 0.05], [0.012, 0.058], [0.007, 0.07], [0, 0.072]].map(([x, y]) => new Vector2(x, y)), 28), '#c9a24e', 'metal', 0.95, 1.03, 0.3);
    papers(s, o.rnd, 0.35, 0.755, -0.05);
    s.cyl(0.085, 0.065, 0.12, '#e9e4da', -1.15, 1.03, 0.26, 'gloss', undefined, 24).prop('calathea', -1.15, 1.13, 0.26, { ry: 2, sx: 0.52 });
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
    const c = '#3a2a66';
    // lateral recortada: base, painel, tela recuada e letreiro
    const side = new Shape2([[-0.44, 0], [0.24, 0], [0.24, 0.8], [0.37, 0.9], [0.34, 0.98], [0.1, 1.05], [-0.04, 1.6], [0.16, 1.68], [0.16, 1.9], [-0.44, 1.9]].map(([z, y]) => new Vector2(z, y)));
    const edge = () => new ExtrudeGeometry(side, { depth: 0.022, bevelEnabled: true, bevelSize: 0.006, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 4 });
    for (const x of [-0.4, 0.4]) s.add(edge(), c, 'gloss', x - 0.011, 0, 0, { ry: Math.PI / 2, sx: -1 });
    s.slab(0.78, 0.8, 0.6, mix(c, '#0d0a16', 0.45), 0, 0.02, -0.1, 'matte').slab(0.78, 1.05, 0.3, mix(c, '#0d0a16', 0.45), 0, 0.82, -0.28, 'matte');
    s.box(0.78, 0.56, 0.03, '#0f1118', 0, 1.05, 0.0, 'gloss', { rx: -0.3 }, 0.01).box(0.78, 0.19, 0.04, '#f0b85a', 0, 1.695, 0.12, 'glow', undefined, 0.008).slab(0.5, 0.075, 0.004, '#8f2a4c', 0, 1.75, 0.142);
    s.box(0.78, 0.04, 0.3, '#1b1d25', 0, 0.9, 0.2, 'gloss', { rx: 0.24 }, 0.01);
    for (const x of [-0.22, 0.14]) {
      s.cyl(0.03, 0.03, 0.008, '#8d9299', x, 0.945, 0.2, 'metal', { rx: 0.24 }, 16).cyl(0.007, 0.007, 0.075, '#c5c9ce', x, 0.945, 0.2, 'metal', undefined, 8).ball(0.024, '#c8453d', x, 1.035, 0.2, 'gloss', undefined, 14);
      ['#35619b', '#e2a93b', '#4c8a56'].forEach((k, i) => s.cyl(0.017, 0.017, 0.012, k, x + 0.075 + i * 0.045, 0.945 + (i % 2) * 0.005, 0.2 - (i % 2) * 0.03, 'gloss', { rx: 0.24 }, 14));
    }
    s.box(0.32, 0.34, 0.015, '#1b1d25', 0, 0.3, 0.205, 'metal', undefined, 0.006);
    for (const x of [-0.07, 0.07]) s.box(0.05, 0.07, 0.01, '#8d9299', x, 0.5, 0.215, 'metal', undefined, 0.004).slab(0.012, 0.035, 0.004, '#ff9a3d', x, 0.515, 0.222, 'glow');
  },
  toilet_stall: (s) => {
    const c = '#8b9a97';
    for (const x of [-0.97, 0.97]) s.box(0.04, 1.75, 1.8, c, x, 0.14, 0, 'matte', undefined, 0.006);
    for (const x of [-0.72, 0.72]) s.box(0.5, 1.75, 0.04, c, x, 0.14, 0.9, 'matte', undefined, 0.006);
    s.box(2, 0.045, 0.05, STEEL, 0, 1.89, 0.9, 'metal', undefined, 0.006);
    for (const x of [-0.97, -0.47, 0.47, 0.97]) s.cyl(0.018, 0.018, 0.15, STEEL, x, 0, 0.9, 'metal', undefined, 12).cyl(0.035, 0.038, 0.015, STEEL, x, 0, 0.9, 'metal', undefined, 14);
    // vaso: pé e bacia torneados, mais compridos que largos
    const white = '#f5f4f0';
    s.add(new LatheGeometry([[0, 0], [0.12, 0], [0.115, 0.03], [0.1, 0.14], [0.13, 0.24], [0.185, 0.34], [0.195, 0.385], [0.165, 0.395], [0.15, 0.35], [0.08, 0.24], [0, 0.22]].map(([x, y]) => new Vector2(x, y)), 36), white, 'gloss', 0, 0, -0.42, { sz: 1.28 });
    s.add(new TorusGeometry(0.168, 0.022, 10, 36), white, 'gloss', 0, 0.402, -0.42, { rx: Math.PI / 2, sy: 1.28, sz: 0.6 }).cyl(0.1, 0.1, 0.004, '#9fc0d0', 0, 0.27, -0.41, 'gloss', { sz: 1.28 }, 20);
    s.box(0.4, 0.36, 0.17, white, 0, 0.42, -0.79, 'gloss', undefined, 0.03).box(0.42, 0.035, 0.19, white, 0, 0.78, -0.785, 'gloss', undefined, 0.014).cyl(0.022, 0.022, 0.008, STEEL, 0, 0.815, -0.785, 'metal', undefined, 16).soft(0.36, 0.4, 0.03, white, 0, 0.42, -0.675, 'gloss', { rx: -0.1 }, { r: 0.014 });
    s.box(0.02, 0.09, 0.05, STEEL, -0.94, 0.72, -0.4, 'metal', undefined, 0.004).cyl(0.052, 0.052, 0.11, '#fbfaf6', -0.88, 0.7, -0.4, 'matte', { rz: Math.PI / 2 }, 20);
    s.cyl(0.05, 0.04, 0.26, '#3c4047', 0.7, 0, -0.75, 'matte', undefined, 18);
  },
  sink: (s) => {
    // gabinete suspenso, tampo de pedra e cuba de apoio
    s.box(0.96, 0.36, 0.48, '#8a6242', 0, 0.42, -0.22, 'wood', undefined, 0.008).slab(0.94, 0.012, 0.004, '#4a3222', 0, 0.6, 0.022).box(0.98, 0.04, 0.54, '#e6e2d8', 0, 0.78, -0.2, 'gloss', undefined, 0.006);
    for (const y of [0.565, 0.74]) s.box(0.2, 0.012, 0.012, '#26282d', 0, y, 0.026, 'metal', undefined, 0.004);
    s.add(new LatheGeometry([[0, 0], [0.12, 0], [0.19, 0.05], [0.215, 0.115], [0.205, 0.118], [0.178, 0.06], [0.11, 0.022], [0, 0.018]].map(([x, y]) => new Vector2(x, y)), 40), '#f8f7f3', 'gloss', 0, 0.82, -0.17, { sz: 0.82 });
    s.cyl(0.022, 0.022, 0.004, '#7d8592', 0, 0.84, -0.17, 'metal', undefined, 16);
    tap(s, 0, 0.82, -0.39);
    s.cyl(0.03, 0.032, 0.11, '#a9714e', 0.36, 0.82, -0.28, 'gloss', undefined, 18).add(tube([[0.36, 0.93, -0.28, 0.006, 0.006], [0.36, 0.97, -0.28, 0.006, 0.006], [0.36, 0.975, -0.24, 0.005, 0.005]], 8), '#26282d', 'metal', 0, 0, 0);
    s.soft(0.16, 0.05, 0.12, '#e8e2d4', -0.36, 0.82, -0.26, 'pile', undefined, { r: 0.02 });
  },
  floor_lamp: (s) => {
    s.cyl(0.15, 0.155, 0.022, FRAME, 0, 0, 0, 'metal', undefined, 36).cyl(0.009, 0.011, 1.5, FRAME, 0, 0.02, 0, 'metal', undefined, 12);
    // cúpula de linho, aberta em cima e embaixo
    s.add(new LatheGeometry([[0.255, 0], [0.19, 0.3], [0.185, 0.3], [0.25, 0]].map(([x, y]) => new Vector2(x, y)), 40), '#f6dfb8', 'glow', 0, 1.38, 0);
  },
};

/** Porta do reservado (peça à parte, que gira): dobradiça na origem, de frente para +Z. */
export const STALL_HINGE = { x: -0.45, z: 0.9 } as const;
export const stallDoor = (s: Shape): void => void s.box(0.9, 1.68, 0.035, '#a4b1ad', 0.45, 0.17, 0, 'matte', undefined, 0.006).box(0.03, 0.12, 0.05, STEEL, 0.79, 0.95, 0.04, 'metal', undefined, 0.006);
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
