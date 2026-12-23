// Natal e Halloween em 3D: quais móveis viram enfeite, as guirlandas e as fantasias. As regras (quando, onde, em quem) são
// as da vista em pixel art, em world/render/seasonal.ts.
import { type BufferGeometry, type Color, ConeGeometry, ExtrudeGeometry, LatheGeometry, Shape as Path, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import type { CharacterFrameRequest } from '../art/api';
import { hash32, mulberry32 } from '../../../shared/hash';
import type { SeasonalTheme } from '../world/api';
import type { AreaLayout, FurniturePlacement } from '../world/layout/types';
import { loft, tube } from './figure';
import { fir, type Foliage, sprigs } from './foliage';
import type { Shape } from './shape';

export type Costume = NonNullable<CharacterFrameRequest['costume']>;
type Prop = 'tree' | 'gift' | 'pumpkin' | 'ghost';

/** O enfeite no lugar de um vaso: a primeira planta alta da área e todas as baixas, menos nos banheiros. */
export function seasonProp(theme: SeasonalTheme, f: FurniturePlacement, layout: AreaLayout): Prop | null {
  if (theme === 'none' || layout.kind === 'restroom') return null;
  if (f.kind === 'plant_small') return theme === 'christmas' ? 'gift' : 'pumpkin';
  if (f.kind !== 'plant_tall' || layout.furniture.find((x) => x.kind === 'plant_tall') !== f) return null;
  return theme === 'christmas' ? 'tree' : hash32(f.id) % 3 === 0 ? 'ghost' : 'pumpkin';
}

const gift = (s: Shape, x: number, z: number, w: number, h: number, paper: string, tape: string, ry: number): void => {
  const [d, t] = [w * 0.85, w * 0.13];
  s.at(x, 0, z, ry, () => {
    s.box(w, h, d, paper, 0, 0, 0, 'gloss', undefined, 0.008).box(w + 0.016, h * 0.24, d + 0.016, paper, 0, h * 0.8, 0, 'gloss', undefined, 0.008);
    s.slab(t, h * 1.05, d + 0.024, tape, 0, 0, 0, 'fabric').slab(w + 0.024, h * 1.052, t, tape, 0, 0, 0, 'fabric');
    // laço: quatro alças, duas pontas e o nó
    for (let i = 0; i < 4; i++) s.add(new TorusGeometry(w * 0.13, w * 0.035, 6, 14), tape, 'fabric', Math.cos(i * 1.571 + 0.5) * w * 0.14, h * 1.05 + w * 0.09, Math.sin(i * 1.571 + 0.5) * w * 0.14, { ry: -(i * 1.571 + 0.5), rz: 0.5, sz: 1.5 });
    for (const e of [-1, 1]) s.box(w * 0.08, 0.006, w * 0.42, tape, e * w * 0.12, h * 1.055, w * 0.2, 'fabric', { ry: e * 0.5 });
    s.ball(w * 0.06, tape, 0, h * 1.05 + w * 0.07, 0, 'fabric', undefined, 8);
  });
};

/** Gomo da abóbora na direção (x, z): 0 no fundo do vinco, 1 no alto. A frente (+z) é o alto de um gomo. */
const rib = (x: number, z: number): number => Math.abs(Math.sin(Math.atan2(z, x) * 5)) ** 0.7;
/** Abóbora de `r` por `h`, em gomos, com o vinco mais escuro. */
function gourd(r: number, h: number): BufferGeometry {
  const g = new SphereGeometry(1, 50, 18);
  const at = g.getAttribute('position');
  for (let i = 0; i < at.count; i++) {
    const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
    const k = (0.86 + 0.14 * rib(x, z)) * r;
    // afunda em volta do cabo e embaixo
    at.setXYZ(i, x * k, (y - Math.sign(y) * 0.34 * Math.max(0, Math.abs(y) - 0.72) * 3.2) * h, z * k);
  }
  g.computeVertexNormals();
  g.userData.shade = (p: Vector3, c: Color) => c.multiplyScalar(0.62 + 0.38 * rib(p.x, p.z));
  return g;
}

const star = (r: number): BufferGeometry => {
  const points = Array.from({ length: 10 }, (_, i) => new Vector2(Math.sin(i * 0.6283), Math.cos(i * 0.6283)).multiplyScalar(i % 2 ? r * 0.42 : r));
  return new ExtrudeGeometry(new Path(points), { depth: r * 0.2, bevelSize: r * 0.08, bevelThickness: r * 0.1, bevelSegments: 1 }).translate(0, 0, -r * 0.1);
};

const DRAW: Record<Prop, (s: Shape, f: Foliage, rnd: () => number) => void> = {
  tree: (s, f, rnd) => {
    // vaso forrado, para o pé não ficar no ar
    s.cyl(0.17, 0.13, 0.24, '#9c7a52', 0, 0, 0, 'fabric', undefined, 20).add(new TorusGeometry(0.168, 0.014, 6, 20), '#7d5f3d', 'fabric', 0, 0.235, 0, { rx: Math.PI / 2 }).cyl(0.155, 0.155, 0.01, '#4a3526', 0, 0.215, 0, 'matte', undefined, 16);
    const colors = ['#b3262e', '#d9a441', '#c9ced6', '#8f1f2b', '#d9a441'];
    fir(s, f, rnd).forEach((tip, i) => {
      if (i % 2) s.ball(0.013, '#ffe2a0', tip.x, tip.y + 0.02, tip.z, 'glow', undefined, 6);
      else if (i % 3 !== 1) s.ball(0.03 + (i % 4) * 0.003, colors[i % 5], tip.x * 0.97, tip.y - 0.035, tip.z * 0.97, 'gloss', undefined, 10);
    });
    s.add(star(0.09), '#ffd977', 'glow', 0, 1.98, 0);
    gift(s, -0.36, 0.3, 0.26, 0.17, '#9c2530', '#e0bd7a', 0.4);
    gift(s, 0.34, 0.32, 0.22, 0.22, '#e8dcc4', '#9c2530', -0.3);
  },
  gift: (s) => {
    gift(s, 0, 0, 0.44, 0.3, '#a62834', '#ecd3a2', 0.25);
    gift(s, 0.25, 0.26, 0.22, 0.16, '#2f6b4d', '#f0dfb4', -0.5);
  },
  pumpkin: (s) => {
    s.add(gourd(0.27, 0.2), '#e07a24', 'gloss', 0, 0.185, 0);
    s.add(tube([[0, 0.31, 0, 0.042, 0.042], [0.004, 0.37, 0, 0.024, 0.024], [0.03, 0.43, 0, 0.02, 0.02]], 8), '#6c7a3f', 'matte', 0, 0, 0);
    // rosto recortado, com a vela acesa dentro: cada pedaço encosta na casca
    const skin = (x: number, y: number) => {
      const flat = Math.sqrt(1 - ((y - 0.185) / 0.2) ** 2) * 0.27;
      const z = Math.sqrt(flat * flat - x * x);
      return z * (0.86 + 0.14 * rib(x, z));
    };
    const cut = (w: number, h: number, x: number, y: number) => s.add(new ConeGeometry(w, h, 3), '#ffcf6b', 'glow', x, y, skin(x, y), { ry: Math.atan2(x, skin(x, y)), sz: 0.5 });
    for (const e of [-1, 1]) cut(0.05, 0.08, e * 0.09, 0.24);
    cut(0.024, 0.036, 0, 0.19);
    for (let i = -4; i <= 4; i++) s.slab(0.03, i % 2 ? 0.026 : 0.044, 0.03, '#ffcf6b', i * 0.028, 0.095 + i * i * 0.0028, skin(i * 0.028, 0.115), 'glow', { ry: i * 0.12 });
  },
  ghost: (s) => {
    const g = new LatheGeometry([[0.33, 0.24], [0.3, 0.42], [0.25, 0.66], [0.22, 0.88], [0.17, 1.04], [0.09, 1.12], [0, 1.14]].map(([x, y]) => new Vector2(x, y)), 48);
    const at = g.getAttribute('position');
    // lençol: dobras que se abrem para a barra
    for (let i = 0; i < at.count; i++) {
      const [x, y, z] = [at.getX(i), at.getY(i), at.getZ(i)];
      const open = Math.max(0, 0.9 - y) / 0.66;
      const fold = Math.sin(Math.atan2(z, x) * 8);
      at.setXYZ(i, x * (1 + fold * 0.11 * open), y + fold * 0.035 * open * open, z * (1 + fold * 0.11 * open));
    }
    g.computeVertexNormals();
    s.add(g, '#f3efe8', 'leaf', 0, 0, 0);
    for (const e of [-1, 1]) s.ball(0.034, '#2a2430', e * 0.075, 0.9, 0.19, 'gloss', { sy: 1.5, sz: 0.5 }, 10);
    s.ball(0.03, '#2a2430', 0, 0.78, 0.222, 'gloss', { sy: 1.4, sz: 0.5 }, 10);
  },
};

export const drawSeasonProp = (s: Shape, prop: Prop, f: Foliage, rnd: () => number): void => DRAW[prop](s, f, rnd);

const bat = (s: Shape, x: number, y: number, z: number, k: number): void => {
  s.ball(0.07 * k, '#47344f', x, y, z, 'matte', { sy: 1.2 }, 8);
  for (const e of [-1, 1]) {
    s.add(new ConeGeometry(0.13 * k, 0.32 * k, 3), '#47344f', 'matte', x + e * 0.19 * k, y + 0.03 * k, z, { rz: e * -1.35, sz: 0.12 });
    s.add(new ConeGeometry(0.025 * k, 0.06 * k, 4), '#47344f', 'matte', x + e * 0.035 * k, y + 0.1 * k, z).ball(0.012 * k, '#f5b95f', x + e * 0.025 * k, y + 0.02 * k, z + 0.065 * k, 'glow', undefined, 5);
  }
};

/** Enfeite sobre a porta do elevador. */
export function drawOverDoor(s: Shape, theme: SeasonalTheme, y: number, f: Foliage): void {
  if (theme === 'halloween') return bat(s, 0, y, 0.12, 1.3);
  const ring = (u: number, r = 0.17) => new Vector3(Math.cos(u * 6.283) * r, y + Math.sin(u * 6.283) * r, 0.07);
  s.add(new TorusGeometry(0.17, 0.03, 6, 20), '#23452f', 'leaf', 0, y, 0.06);
  sprigs(f, mulberry32(7), ring, 34, 0.19);
  for (let i = 0; i < 6; i++) s.ball(0.024, i % 2 ? '#b3262e' : '#d9a441', ring(i / 6).x, ring(i / 6).y, 0.15, 'gloss', undefined, 8);
  for (const e of [-1, 1]) s.add(new TorusGeometry(0.045, 0.014, 6, 12), '#b3262e', 'fabric', e * 0.05, y - 0.17, 0.15, { sy: 0.7, rz: e * 0.4 }).box(0.03, 0.12, 0.008, '#b3262e', e * 0.03, y - 0.3, 0.15, 'fabric', { rz: e * 0.25 });
}

/** Festão ao longo do alto de uma parede, de `a` a `b`, com luzinhas; no Halloween, morcego e teias. */
export function drawGarland(s: Shape, theme: SeasonalTheme, a: number, b: number, top: number, f: Foliage): void {
  const xmas = theme === 'christmas';
  const swags = Math.max(1, Math.round((b - a) / 3));
  // o cordão: arcos de um prego a outro, acima das placas
  const path = (u: number) => new Vector3(a + u * (b - a), top - 0.05 - Math.abs(Math.sin(u * swags * Math.PI)) * 0.09, 0.05);
  const n = swags * 8;
  for (let i = 0; i < n; i++) {
    const [p, q] = [path(i / n), path((i + 1) / n)];
    const l = Math.hypot(q.x - p.x, q.y - p.y);
    const r = xmas ? 0.018 : 0.012;
    s.cyl(r, r, l + 0.01, xmas ? '#23452f' : '#3d2f47', (p.x + q.x) / 2, (p.y + q.y) / 2 - l / 2, 0.05, xmas ? 'leaf' : 'matte', { rz: Math.atan2(q.y - p.y, q.x - p.x) - Math.PI / 2 }, 5);
    if (i % 2) s.ball(xmas ? 0.022 : 0.03, xmas ? ['#ffe4a9', '#ff9a8a', '#a9e0b0', '#a9cdf5'][((i - 1) / 2) % 4] : '#ffb45a', p.x, p.y - (xmas ? 0.03 : 0.05), 0.12, 'glow', undefined, 7);
  }
  if (xmas) sprigs(f, mulberry32(Math.round((b - a) * 100)), path, Math.round((b - a) * 11), 0.2);
  if (xmas) return;
  if (b - a > 5.6) bat(s, (a + b) / 2, top - 0.75, 0.12, 1.6);
  for (const e of [-1, 1]) {
    const x = e < 0 ? a + 0.05 : b - 0.05;
    for (let i = 0; i < 4; i++) {
      const t = (i / 3) * (Math.PI / 2);
      s.slab(0.75, 0.008, 0.004, '#d6bfdd', x - e * Math.cos(t) * 0.375, top - 0.09 - Math.sin(t) * 0.375, 0.03, 'matte', { rz: e * t });
      for (const r of i ? [0.25, 0.48, 0.7] : []) {
        const m = t - Math.PI / 12;
        s.slab(r * 0.52, 0.007, 0.004, '#d6bfdd', x - e * Math.cos(m) * r * 0.966, top - 0.09 - Math.sin(m) * r * 0.966, 0.031, 'matte', { rz: -e * (Math.PI / 2 - m) });
      }
    }
  }
}

/** Chapéu da fantasia, na cabeça (centro na origem, raio `r`). */
export function drawHat(s: Shape, costume: Costume, r: number): void {
  if (costume === 'santa') {
    // gorro mole, com a ponta caída para o lado
    s.add(tube([[0, 0.055, -0.01, r * 1.1, r * 1.12], [0, 0.13, -0.016, r * 1.03, r * 1.05], [0.004, 0.195, -0.022, r * 0.8, r * 0.82], [0.03, 0.25, -0.03, r * 0.52, r * 0.55], [0.085, 0.283, -0.04, r * 0.32, r * 0.34], [0.15, 0.27, -0.045, r * 0.2, r * 0.22], [0.195, 0.22, -0.045, r * 0.12, r * 0.12]], 18), '#c93945', 'fabric', 0, 0, 0);
    s.add(new TorusGeometry(r * 1.07, 0.034, 9, 26), '#fff3d9', 'pile', 0, 0.075, -0.01, { rx: Math.PI / 2 - 0.1 }).ball(0.042, '#fff3d9', 0.205, 0.195, -0.045, 'pile', undefined, 12);
  } else if (costume === 'witch') {
    s.cyl(0.3, 0.3, 0.016, '#372641', 0, 0.1, -0.01, 'fabric', { rx: -0.1 }, 20).add(new ConeGeometry(r * 0.92, 0.36, 14), '#50336f', 'fabric', 0, 0.28, -0.03, { rx: -0.16 }).cyl(r * 0.9, r * 0.95, 0.045, '#e9a548', 0, 0.115, -0.012, 'fabric', { rx: -0.1 }, 16);
  } else if (costume === 'pumpkin') {
    s.add(gourd(0.2, 0.12), '#e07a24', 'gloss', 0, 0.14, -0.01);
    s.cyl(0.014, 0.026, 0.09, '#6c7a3f', 0, 0.21, -0.01, 'matte', { rz: 0.2 }, 6);
  }
}

/** Capa do vampiro, no tronco. */
export function drawCape(s: Shape): void {
  /** Pano em volta das costas, com `reach` para cada lado, em cada altura: meia largura, recuo e dobras. */
  const cloth = (rows: readonly (readonly [y: number, w: number, d: number, fold: number])[], reach: number, thick: number) =>
    loft(
      rows.map(([y, w, d, fold]) => {
        const side = (out: number) =>
          Array.from({ length: 15 }, (_, i): [number, number, number] => {
            const q = reach * (i / 7 - 1);
            const r = 1 + fold * Math.sin(i * 2.1);
            return [Math.sin(q) * (w * r + out), y, -Math.cos(q) * (d * r + out) - 0.01];
          });
        return [...side(0), ...side(-thick).reverse()];
      }),
      true,
    );
  s.add(cloth([[0.5, 0.075, 0.07, 0], [0.475, 0.12, 0.09, 0], [0.445, 0.215, 0.118, 0], [0.4, 0.262, 0.135, 0], [0.2, 0.272, 0.15, 0.015], [-0.1, 0.285, 0.18, 0.04], [-0.42, 0.31, 0.215, 0.07]], 1.55, 0.008), '#35283e', 'fabric', 0, 0, 0);
  const collar = [[0.47, 0.085, 0.078, 0], [0.53, 0.115, 0.1, 0], [0.62, 0.165, 0.135, 0]] as const;
  s.add(cloth(collar, 2.05, 0.006), '#35283e', 'fabric', 0, 0, 0).add(cloth(collar.map(([y, w, d]) => [y - 0.004, w - 0.007, d - 0.007, 0] as const), 1.98, 0.004), '#8c2a48', 'fabric', 0, 0, 0);
}
