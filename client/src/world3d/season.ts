// Natal e Halloween em 3D: quais móveis viram enfeite, as guirlandas e as fantasias. As regras (quando, onde, em quem) são
// as da vista em pixel art, em world/render/seasonal.ts.
import { ConeGeometry, IcosahedronGeometry, LatheGeometry, TorusGeometry, Vector2 } from 'three';
import type { CharacterFrameRequest } from '../art/api';
import { hash32 } from '../../../shared/hash';
import type { SeasonalTheme } from '../world/api';
import type { AreaLayout, FurniturePlacement } from '../world/layout/types';
import { loft, tube } from './figure';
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
  s.at(x, 0, z, ry, () => {
    s.box(w, h, w * 0.85, paper, 0, 0, 0, 'gloss').slab(w * 0.16, h + 0.012, w * 0.86 + 0.012, tape, 0, 0, 0, 'fabric').slab(w + 0.012, h + 0.01, w * 0.14, tape, 0, 0, 0, 'fabric');
    for (const e of [-1, 1]) s.add(new TorusGeometry(w * 0.13, w * 0.04, 5, 10), tape, 'fabric', e * w * 0.13, h + w * 0.08, 0, { ry: 0.4 * e, rz: 0.3 * e });
  });
};

const DRAW: Record<Prop, (s: Shape) => void> = {
  tree: (s) => {
    s.cyl(0.07, 0.09, 0.3, '#80573d', 0, 0, 0, 'wood', undefined, 8);
    for (let i = 0; i < 4; i++) s.add(new ConeGeometry(0.56 - i * 0.12, 0.62, 14), i % 2 ? '#387956' : '#2b6349', 'leaf', 0, 0.5 + i * 0.36, 0, { ry: i });
    const colors = ['#e05250', '#ffc45d', '#7fb4e6', '#e47aa8'];
    for (let i = 0; i < 26; i++) {
      const row = i % 4;
      const a = i * 2.399;
      const r = 0.5 - row * 0.115;
      s.ball(i % 3 ? 0.035 : 0.022, i % 3 ? colors[i % 4] : '#ffe8b2', Math.cos(a) * r, 0.27 + row * 0.36, Math.sin(a) * r, i % 3 ? 'gloss' : 'glow', undefined, 7);
    }
    s.add(new IcosahedronGeometry(0.085, 0), '#ffd86a', 'glow', 0, 1.95, 0);
    gift(s, -0.38, 0.32, 0.26, 0.2, '#a82d42', '#e5c17b', 0.4);
    gift(s, 0.36, 0.34, 0.24, 0.24, '#e6b357', '#b33549', -0.3);
  },
  gift: (s) => {
    gift(s, 0, 0, 0.46, 0.34, '#bf3849', '#efd1a0', 0.25);
    gift(s, 0.24, 0.24, 0.22, 0.17, '#3f7f5f', '#ffe8b2', -0.5);
  },
  pumpkin: (s) => {
    for (let i = 0; i < 8; i++) s.ball(0.16, i % 2 ? '#e18b39' : '#d2762e', Math.cos((i / 8) * Math.PI * 2) * 0.13, 0.2, Math.sin((i / 8) * Math.PI * 2) * 0.13, 'gloss', { sy: 1.15 }, 10);
    s.cyl(0.025, 0.045, 0.13, '#557342', 0, 0.36, 0, 'matte', { rz: 0.2 }, 7);
    for (const e of [-1, 1]) s.add(new ConeGeometry(0.045, 0.07, 3), '#ffd680', 'glow', e * 0.09, 0.25, 0.265, { rx: 0.1 });
    for (let i = -2; i <= 2; i++) s.slab(0.04, 0.035, 0.02, '#ffd680', i * 0.042, 0.115 + Math.abs(i) * 0.014, 0.278 - Math.abs(i) * 0.012, 'glow');
  },
  ghost: (s) => {
    s.add(new LatheGeometry([[0.32, 0.3], [0.27, 0.36], [0.28, 0.6], [0.25, 0.9], [0.15, 1.08], [0, 1.13]].map(([x, y]) => new Vector2(x, y)), 18), '#fff4ed', 'leaf', 0, 0, 0);
    for (let i = 0; i < 7; i++) s.ball(0.075, '#fff4ed', Math.cos(i * 0.898) * 0.25, 0.31, Math.sin(i * 0.898) * 0.25, 'matte', undefined, 8);
    for (const e of [-1, 1]) s.ball(0.035, '#574563', e * 0.085, 0.84, 0.225, 'gloss', { sy: 1.5 }, 8).ball(0.075, '#fff4ed', e * 0.29, 0.7, 0.08, 'matte', { sx: 1.3 }, 8);
    s.ball(0.032, '#574563', 0, 0.7, 0.255, 'gloss', { sy: 1.3 }, 8);
  },
};

export const drawSeasonProp = (s: Shape, prop: Prop): void => DRAW[prop](s);

const bat = (s: Shape, x: number, y: number, z: number, k: number): void => {
  s.ball(0.07 * k, '#47344f', x, y, z, 'matte', { sy: 1.2 }, 8);
  for (const e of [-1, 1]) {
    s.add(new ConeGeometry(0.13 * k, 0.32 * k, 3), '#47344f', 'matte', x + e * 0.19 * k, y + 0.03 * k, z, { rz: e * -1.35, sz: 0.12 });
    s.add(new ConeGeometry(0.025 * k, 0.06 * k, 4), '#47344f', 'matte', x + e * 0.035 * k, y + 0.1 * k, z).ball(0.012 * k, '#f5b95f', x + e * 0.025 * k, y + 0.02 * k, z + 0.065 * k, 'glow', undefined, 5);
  }
};

/** Enfeite sobre a porta do elevador. */
export function drawOverDoor(s: Shape, theme: SeasonalTheme, y: number): void {
  if (theme === 'halloween') return bat(s, 0, y, 0.12, 1.3);
  s.add(new TorusGeometry(0.17, 0.055, 7, 18), '#347653', 'leaf', 0, y, 0.07);
  for (let i = 0; i < 6; i++) s.ball(0.026, i % 2 ? '#e45c58' : '#ffd86a', Math.cos(i * 1.047) * 0.17, y + Math.sin(i * 1.047) * 0.17, 0.125, 'gloss', undefined, 7);
  for (const e of [-1, 1]) s.add(new ConeGeometry(0.05, 0.12, 6), '#c93945', 'fabric', e * 0.055, y - 0.17, 0.12, { rz: e * 1.2 });
}

/** Festão ao longo do alto de uma parede, de `a` a `b`, com luzinhas; no Halloween, morcego e teias. */
export function drawGarland(s: Shape, theme: SeasonalTheme, a: number, b: number, top: number): void {
  const xmas = theme === 'christmas';
  const swags = Math.max(1, Math.round((b - a) / 3));
  const step = (b - a) / swags;
  const at = (u: number) => top - 0.16 - Math.sin(u * Math.PI) * 0.2;
  for (let i = 0; i < swags; i++)
    for (let j = 0; j < 7; j++) {
      const [u0, u1] = [j / 7, (j + 1) / 7];
      const [x0, x1, y0, y1] = [a + (i + u0) * step, a + (i + u1) * step, at(u0), at(u1)];
      const r = xmas ? 0.045 : 0.014;
      s.cyl(r, r, Math.hypot(x1 - x0, y1 - y0) + 0.02, xmas ? '#347653' : '#584068', (x0 + x1) / 2, (y0 + y1) / 2 - Math.hypot(x1 - x0, y1 - y0) / 2, 0.06, xmas ? 'leaf' : 'matte', { rz: Math.atan2(y1 - y0, x1 - x0) - Math.PI / 2 }, 5);
      if (j % 2) s.ball(0.038, xmas ? ['#ffe4a9', '#ff9a8a', '#a9e0b0', '#a9cdf5'][(i + j) % 4] : '#ffb45a', x0, y0 - 0.06, 0.1, 'glow', undefined, 6);
    }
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
    s.add(new TorusGeometry(r * 1.07, 0.034, 9, 26), '#fff3d9', 'curly', 0, 0.075, -0.01, { rx: Math.PI / 2 - 0.1 }).ball(0.042, '#fff3d9', 0.205, 0.195, -0.045, 'curly', undefined, 12);
  } else if (costume === 'witch') {
    s.cyl(0.3, 0.3, 0.016, '#372641', 0, 0.1, -0.01, 'fabric', { rx: -0.1 }, 20).add(new ConeGeometry(r * 0.92, 0.36, 14), '#50336f', 'fabric', 0, 0.28, -0.03, { rx: -0.16 }).cyl(r * 0.9, r * 0.95, 0.045, '#e9a548', 0, 0.115, -0.012, 'fabric', { rx: -0.1 }, 16);
  } else if (costume === 'pumpkin') {
    for (let i = 0; i < 8; i++) s.ball(0.1, i % 2 ? '#ed963c' : '#dc792e', Math.cos(i * 0.785) * 0.1, 0.13, Math.sin(i * 0.785) * 0.1 - 0.01, 'gloss', { sy: 0.85 }, 9);
    s.cyl(0.018, 0.03, 0.08, '#47754b', 0, 0.2, -0.01, 'matte', { rz: 0.2 }, 6);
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
      undefined,
      true,
    );
  s.add(cloth([[0.5, 0.075, 0.07, 0], [0.475, 0.12, 0.09, 0], [0.445, 0.215, 0.118, 0], [0.4, 0.262, 0.135, 0], [0.2, 0.272, 0.15, 0.015], [-0.1, 0.285, 0.18, 0.04], [-0.42, 0.31, 0.215, 0.07]], 1.55, 0.008), '#35283e', 'fabric', 0, 0, 0);
  const collar = [[0.47, 0.085, 0.078, 0], [0.53, 0.115, 0.1, 0], [0.62, 0.165, 0.135, 0]] as const;
  s.add(cloth(collar, 2.05, 0.006), '#35283e', 'fabric', 0, 0, 0).add(cloth(collar.map(([y, w, d]) => [y - 0.004, w - 0.007, d - 0.007, 0] as const), 1.98, 0.004), '#8c2a48', 'fabric', 0, 0, 0);
}
