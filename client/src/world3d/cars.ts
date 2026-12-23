// Carros da rua em 3D. Quem decide onde cada um está é a simulação (world/sim/street.ts); o tamanho vem do mesmo CAR_DIMS,
// porque é com ele que ela calcula a distância entre um e outro.
import { type BufferGeometry, Group } from 'three';
import { TILE } from '../art/api';
import { CAR_DIMS, type CarKind } from '../world/render/traffic';
import type { StreetCar } from '../world/sim/street';
import { loft, type P3, tube } from './figure';
import type { Glow } from './fx';
import { type Finish, Palette, Shape } from './shape';

const COLORS = ['#d9534a', '#3f7fd8', '#f2f2ee', '#2fb3a3', '#5c667c', '#8a5cc7', '#3f9a52', '#c7c9cf'];
const GLASS = '#1b2836';
const WIDTH = 1.06;
/** Do pé do sprite (y do carro na simulação) ao meio do carro, em tiles. */
const DEPTH = 0.55;

/** Desenho de cada carro. Os `x` são frações do meio comprimento (1 = para-choque da frente); os outros, alturas em tiles. */
interface Lines {
  /** Pé do para-brisa, começo e fim do teto, pé do vidro de trás. */
  glass: readonly [number, number, number, number];
  belt: number;
  roof: number;
  nose: number;
  tail: number;
}
const LINES: Record<Exclude<CarKind, 'bus'>, Lines> = {
  sedan: { glass: [0.36, 0.06, -0.44, -0.74], belt: 0.58, roof: 0.93, nose: 0.5, tail: 0.55 },
  taxi: { glass: [0.36, 0.06, -0.44, -0.74], belt: 0.58, roof: 0.93, nose: 0.5, tail: 0.55 },
  hatch: { glass: [0.4, 0.08, -0.62, -0.93], belt: 0.59, roof: 0.95, nose: 0.5, tail: 0.58 },
  coupe: { glass: [0.24, -0.08, -0.36, -0.84], belt: 0.54, roof: 0.84, nose: 0.45, tail: 0.53 },
  suv: { glass: [0.42, 0.14, -0.74, -0.95], belt: 0.67, roof: 1.08, nose: 0.6, tail: 0.67 },
  pickup: { glass: [0.46, 0.22, -0.08, -0.15], belt: 0.65, roof: 1.02, nose: 0.58, tail: 0.6 },
  van: { glass: [0.66, 0.4, -0.92, -0.97], belt: 0.72, roof: 1.22, nose: 0.6, tail: 0.72 },
};
const SIDES = [-1, 1] as const;

/** Corte de um carro em `x`: retângulo de cantos redondos. `lean`: quanto o alto é mais estreito que o pé. */
function slice(x: number, half: number, y0: number, y1: number, lean = 0, square = 0.45): P3[] {
  return Array.from({ length: 20 }, (_, i): P3 => {
    const q = (i / 20) * Math.PI * 2;
    const [c, n] = [Math.cos(q), Math.sin(q)];
    const up = (Math.sign(n) * Math.abs(n) ** square + 1) / 2;
    return [x, y0 + (y1 - y0) * up, Math.sign(c) * Math.abs(c) ** square * half * (1 - lean * up)];
  });
}

function wheels(s: Shape, xs: readonly number[], r: number, half: number): void {
  for (const x of xs)
    for (const z of SIDES) {
      s.cyl(r + 0.045, r + 0.045, 0.05, '#0e1013', x, r - 0.02, z * (half - 0.018), 'matte', { rx: Math.PI / 2 }, 20);
      s.cyl(r, r, 0.13, '#1b1d21', x, r - 0.065, z * (half - 0.045), 'matte', { rx: Math.PI / 2 }, 20).cyl(r * 0.66, r * 0.66, 0.012, '#b9bec6', x, r - 0.006, z * (half + 0.021), 'metal', { rx: Math.PI / 2 }, 16);
      for (let k = 0; k < 5; k++) s.slab(r * 0.2, r * 0.46, 0.01, '#2a2d33', x + Math.sin(k * 1.257) * r * 0.4, r * 0.77 + Math.cos(k * 1.257) * r * 0.4, z * (half + 0.026), 'matte', { rz: -k * 1.257 });
    }
}

function bus(s: Shape, half: number, color: string): void {
  const w = WIDTH / 2 + 0.05;
  const shell = (y0: number, y1: number, grow: number, from: number, to: number) => loft([[from, 0.93], [from + 0.02, 0.98], [from + 0.08, 1], [to - 0.08, 1], [to - 0.02, 0.98], [to, 0.93]].map(([t, k]) => slice(t * half, (w + grow) * k, y0, y1, 0.03, 0.26)));
  s.add(shell(0.2, 1.72, 0, -1, 1), color, 'gloss', 0, 0, 0).add(shell(0.84, 1.4, 0.006, -0.96, 0.9), GLASS, 'gloss', 0, 0, 0).add(shell(0.6, 0.68, 0.007, -1.001, 1.001), '#f4f4f0', 'gloss', 0, 0, 0);
  for (let x = -half + 0.72; x < half - 0.5; x += 0.72) for (const z of SIDES) s.slab(0.045, 0.56, 0.012, color, x, 0.84, z * (w + 0.002), 'gloss', { rx: z * -0.03 });
  s.add(loft([0.985, 1.004].map((t) => slice(t * half, w * 0.9, 0.74, 1.5, 0.04, 0.3))), GLASS, 'gloss', 0, 0, 0).slab(0.02, 0.13, 0.66, '#ffcf6a', half + 0.008, 1.52, 0, 'glow');
  s.box(1.3, 0.1, 0.66, '#dfe2e6', -0.6, 1.7, 0, 'matte').box(0.8, 0.07, 0.5, '#dfe2e6', 1, 1.7, 0, 'matte');
  wheels(s, [-half + 0.85, half - 0.95], 0.24, w);
  ends(s, half, 0.48, 0.52, w);
}

/** Faróis, lanternas, grade e placas. */
function ends(s: Shape, half: number, nose: number, tail: number, w: number): void {
  for (const z of SIDES) {
    s.ball(0.075, '#fffaf0', half * 0.965, nose - 0.075, z * w * 0.68, 'gloss', { sx: 0.7, sy: 0.72, sz: 1.35 }, 12);
    s.ball(0.07, '#a81f2c', -half * 0.965, tail - 0.08, z * w * 0.72, 'gloss', { sx: 0.7, sy: 0.75, sz: 1.3 }, 12);
  }
  s.box(0.05, 0.085, w * 0.92, '#15171b', half - 0.02, nose - 0.2, 0, 'gloss').slab(0.02, 0.075, 0.27, '#f2f2ee', half + 0.008, nose - 0.27, 0).slab(0.02, 0.075, 0.27, '#f2f2ee', -half - 0.004, tail - 0.24, 0);
}

/** Carro com o meio na origem e a frente para +X. */
export function drawCar(s: Shape, kind: CarKind, color: string): void {
  const half = (CAR_DIMS[kind].w / TILE - 0.12) / 2;
  if (kind === 'bus') return bus(s, half, color);
  const w = WIDTH / 2;
  const { glass, belt, roof, nose, tail } = LINES[kind];
  const [ws, rf, rr, rb] = glass.map((t) => t * half);
  // carroceria: do para-choque de trás ao da frente
  const rows = [
    [-1, 0.8, 0.27, tail - 0.1],
    [-0.975, 0.91, 0.21, tail - 0.03],
    [-0.9, 0.97, 0.17, tail],
    [Math.min(-0.72, glass[3]), 1, 0.16, belt - 0.005],
    [0, 1, 0.16, belt],
    [glass[0], 1, 0.16, belt - 0.01],
    [(glass[0] + 0.9) / 2, 0.985, 0.16, (belt + nose) / 2 + 0.018],
    [0.9, 0.95, 0.17, nose],
    [0.97, 0.88, 0.21, nose - 0.05],
    [1, 0.76, 0.27, nose - 0.13],
  ].sort((a, b) => a[0] - b[0]);
  s.add(loft(rows.map(([t, k, y0, y1]) => slice(t * half, w * k, y0, y1, 0.07))), color, 'gloss', 0, 0, 0).slab(half * 1.62, 0.07, WIDTH * 0.985, '#17191d', 0, 0.15, 0);
  // vidros e, por cima, o teto e as colunas na cor do carro
  const top = w * 0.94;
  const lean = 0.2;
  const at = (x: number, y: number) => slice(x, top, belt - 0.05, y, lean * ((y - belt + 0.05) / (roof - belt + 0.05)), 0.32);
  const mid = (rf + rr) / 2;
  s.add(loft([at(rb, belt), at(rr, roof - 0.03), at(mid, roof - 0.01), at(rf, roof - 0.03), at(ws, belt)]), GLASS, 'gloss', 0, 0, 0);
  const narrow = top * (1 - lean);
  s.add(loft([[rr - 0.05, 0.94, -0.03], [rr, 1.02, -0.01], [mid, 1.04, 0.01], [rf, 1.02, -0.01], [rf + 0.05, 0.94, -0.03]].map(([x, k, y]) => slice(x, narrow * k, roof + y - 0.035, roof + y + 0.012, 0, 0.6))), color, 'gloss', 0, 0, 0);
  for (const z of SIDES) {
    const pillar = (x0: number, x1: number, r: number) => s.add(tube([[x0, belt - 0.02, z * top * 0.985, r, r * 0.6], [x1, roof - 0.025, z * narrow, r, r * 0.6]], 8), color, 'gloss', 0, 0, 0);
    pillar(ws, rf + 0.02, 0.026);
    pillar(rb, rr - 0.02, 0.04);
    if (kind !== 'coupe' && kind !== 'pickup') pillar(mid + 0.03, mid + 0.03, 0.03);
    s.ball(0.055, color, ws - 0.1, belt + 0.05, z * (w + 0.045), 'gloss', { sx: 0.7, sy: 0.8 }, 10);
    s.slab(0.012, belt - 0.24, 0.006, '#17191d', mid + 0.03, 0.22, z * (w + 0.001), 'matte').slab(0.1, 0.018, 0.02, '#c5c9cf', mid - 0.12, belt - 0.1, z * w * 0.985, 'metal');
  }
  if (kind === 'van') s.add(loft([rb - 0.005, rr, mid, mid + 0.18].map((x, i) => slice(x, top + 0.008, belt - 0.05, roof - (i ? 0.02 : 0.1), lean * 0.96, 0.32))), color, 'gloss', 0, 0, 0);
  if (kind === 'pickup') {
    const [a, b] = [-half + 0.09, rb - 0.03];
    s.slab(b - a, 0.02, WIDTH * 0.8, '#1d2025', (a + b) / 2, belt - 0.005, 0, 'matte');
    for (const z of SIDES) s.box(b - a + 0.05, 0.12, 0.07, color, (a + b) / 2, belt - 0.03, z * (w - 0.055), 'gloss');
    s.box(0.06, 0.12, WIDTH * 0.92, color, a - 0.01, belt - 0.03, 0, 'gloss');
  }
  if (kind === 'taxi') {
    s.box(0.18, 0.1, 0.34, '#fff3c4', mid, roof + 0.012, 0, 'glow');
    for (let i = 0; i < 16; i++) for (const z of SIDES) s.slab(0.07, 0.035, 0.006, i % 2 ? '#17191d' : '#f4f4f0', -0.56 + i * 0.07, 0.4, z * (w + 0.002), 'matte');
  }
  wheels(s, [-half + 0.44, half - 0.42], 0.195, w);
  ends(s, half, nose, tail, w);
}

const models = new Map<string, Map<Finish, BufferGeometry>>();

export class Cars {
  readonly root = new Group();
  readonly palette = new Palette();
  private readonly nodes = new Map<StreetCar, Group>();

  /** Põe cada carro no lugar; à noite, acende faróis e lanternas. Devolve se há algum na rua. */
  sync(cars: readonly StreetCar[], glow: Glow, night: number, now: number): boolean {
    for (const [car, node] of this.nodes) {
      if (cars.includes(car)) continue;
      node.removeFromParent();
      this.nodes.delete(car);
    }
    for (const car of cars) {
      let node = this.nodes.get(car);
      if (!node) {
        const color = car.kind === 'taxi' ? '#f5c242' : car.kind === 'bus' ? ['#3a9a52', '#3f7fd8'][car.color % 2] : COLORS[car.color % COLORS.length];
        const key = `${car.kind}|${color}`;
        let model = models.get(key);
        if (!model) {
          const s = new Shape();
          drawCar(s, car.kind, color);
          models.set(key, (model = s.geometries()));
        }
        node = this.palette.meshes(model);
        node.rotation.y = car.dir > 0 ? 0 : Math.PI;
        this.nodes.set(car, node);
        this.root.add(node);
      }
      const x = car.x / TILE;
      const z = (car.y + car.dy) / TILE - DEPTH;
      node.position.set(x, -0.055, z);
      const half = CAR_DIMS[car.kind].w / TILE / 2;
      const y = car.kind === 'bus' ? 0.42 : 0.38;
      if (night > 0.05)
        for (const s of [-0.36, 0.36]) {
          glow.bulb(x + car.dir * (half - 0.02), y, z + s, 0.62, '#fff0c4', night);
          glow.bulb(x - car.dir * (half - 0.02), y, z + s, 0.5, '#ff4a3a', night * (car.braking ? 1 : 0.55));
        }
      if (night > 0.05) glow.pool(x + car.dir * (half + 1.5), z, 3.4, 1.7, '#ffe9b8', night * 0.55);
      if (car.blink && Math.floor(now / 380) % 2 === 0) for (const e of [-1, 1]) glow.bulb(x + car.dir * e * (half - 0.05), y, z - car.dir * 0.45, 0.5, '#ffb02e', 1);
    }
    return cars.length > 0;
  }

  dispose(): void {
    // os modelos ficam guardados para a próxima vez
    this.root.removeFromParent();
    this.palette.dispose();
  }
}
