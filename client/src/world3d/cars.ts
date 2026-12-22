// Carros da rua em 3D. Quem decide onde cada um está é a simulação (world/sim/street.ts); o tamanho vem do mesmo CAR_DIMS,
// porque é com ele que ela calcula a distância entre um e outro.
import { BoxGeometry, type BufferGeometry, Group } from 'three';
import { TILE } from '../art/api';
import { mix } from '../art/core/color';
import { CAR_DIMS, type CarKind } from '../world/render/traffic';
import type { StreetCar } from '../world/sim/street';
import type { Glow } from './fx';
import { type Finish, Palette, Shape } from './shape';

const COLORS = ['#d9534a', '#3f7fd8', '#f2f2ee', '#2fb3a3', '#5c667c', '#8a5cc7', '#3f9a52', '#c7c9cf'];
const GLASS = '#33506f';
const WIDTH = 1.06;
/** Do pé do sprite (y do carro na simulação) ao meio do carro, em tiles. */
const DEPTH = 0.55;

/** Caixa com o topo menor que a base (cabine). `front` e `back`: quanto cada ponta recua no topo. */
function cabin(w: number, h: number, d: number, front: number, back: number): BufferGeometry {
  const g = new BoxGeometry(w, h, d);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) if (p.getY(i) > 0) p.setXYZ(i, p.getX(i) + (p.getX(i) > 0 ? -front : back), p.getY(i), p.getZ(i) * 0.86);
  g.computeVertexNormals();
  return g;
}

/** Carro com o meio na origem e a frente para +X. */
function draw(s: Shape, kind: CarKind, color: string): void {
  const L = CAR_DIMS[kind].w / TILE - 0.12;
  const half = L / 2;
  const bus = kind === 'bus';
  const r = bus ? 0.24 : 0.19;
  const [low, dark] = [bus ? 0.2 : 0.17, mix(color, '#10141c', 0.35)];
  const wheels = bus ? [-half + 0.8, half - 0.9] : [-half + 0.42, half - 0.42];
  for (const x of wheels)
    for (const z of [-1, 1]) s.cyl(r, r, 0.14, '#23272f', x, r - 0.07, z * (WIDTH / 2 - 0.06), 'matte', { rx: Math.PI / 2 }, 14).cyl(r * 0.55, r * 0.55, 0.15, '#c7ccd4', x, r - 0.075, z * (WIDTH / 2 - 0.055), 'metal', { rx: Math.PI / 2 }, 10);
  const lamps = (y: number) => {
    for (const z of [-0.36, 0.36]) s.box(0.05, 0.1, 0.2, '#fff6d8', half - 0.005, y, z, 'gloss').box(0.05, 0.1, 0.18, '#c4283a', -half + 0.005, y, z, 'gloss');
    s.box(0.05, 0.08, 0.3, '#ffffff', half + 0.012, y - 0.12, 0).box(0.05, 0.08, 0.3, '#ffffff', -half - 0.012, y - 0.12, 0);
  };
  if (bus) {
    s.box(L, 1.5, WIDTH + 0.12, color, 0, low, 0, 'gloss', undefined, 0.09).box(L - 0.35, 0.5, WIDTH + 0.14, GLASS, -0.05, 0.92, 0, 'gloss', undefined, 0.03);
    for (let x = -half + 0.8; x < half - 0.4; x += 0.7) s.slab(0.05, 0.5, WIDTH + 0.15, color, x, 0.92, 0, 'gloss');
    s.box(0.06, 0.66, WIDTH - 0.1, GLASS, half - 0.01, 0.8, 0, 'gloss').slab(L, 0.07, WIDTH + 0.13, '#ffffff', 0, 0.68, 0, 'gloss').slab(0.03, 0.14, 0.6, '#ffcf6a', half + 0.01, 1.5, 0, 'glow').box(1.2, 0.12, 0.6, '#e7e9ec', -0.6, 1.7, 0);
    return lamps(0.42);
  }
  const tall = kind === 'van' || kind === 'suv' ? 0.12 : 0;
  const base = 0.4 + tall * 0.6;
  s.box(L, base, WIDTH, color, 0, low, 0, 'gloss', undefined, 0.1).slab(L * 0.96, 0.08, WIDTH + 0.02, dark, 0, low, 0);
  const top = low + base - 0.02;
  // [comprimento, centro, recuo da frente, recuo de trás, altura]
  const [cl, cx, front, back, ch] = {
    sedan: [1.28, -0.1, 0.32, 0.26, 0.38],
    taxi: [1.28, -0.1, 0.32, 0.26, 0.38],
    hatch: [1.2, -0.22, 0.32, 0.12, 0.4],
    coupe: [1.2, -0.18, 0.42, 0.36, 0.33],
    suv: [1.66, -0.22, 0.3, 0.1, 0.44],
    pickup: [1.0, 0.18, 0.28, 0.06, 0.42],
    van: [2.2, -0.16, 0.36, 0.03, 0.62],
  }[kind];
  s.add(cabin(cl, ch, WIDTH * 0.92, front, back), GLASS, 'gloss', cx, top + ch / 2, 0);
  s.box(cl - front - back + 0.06, 0.05, WIDTH * 0.8, color, cx + (back - front) / 2, top + ch - 0.015, 0, 'gloss');
  if (kind === 'van') s.box(cl * 0.62, ch * 0.94, WIDTH * 0.95, color, cx - cl * 0.17, top, 0, 'gloss', undefined, 0.05);
  else if (kind !== 'coupe') s.slab(0.07, ch, WIDTH * 0.9, color, cx - 0.05, top, 0, 'gloss');
  if (kind === 'pickup') s.box(1.15, 0.04, WIDTH * 0.78, '#2a2f3d', -half + 0.68, top - 0.005, 0).box(0.06, 0.16, WIDTH, color, -half + 0.06, top - 0.04, 0, 'gloss').box(1.15, 0.16, 0.07, color, -half + 0.66, top - 0.04, WIDTH / 2 - 0.04, 'gloss').box(1.15, 0.16, 0.07, color, -half + 0.66, top - 0.04, -WIDTH / 2 + 0.04, 'gloss');
  if (kind === 'taxi') s.box(0.2, 0.12, 0.36, '#fff3c4', cx, top + ch + 0.02, 0, 'glow').slab(L * 0.8, 0.07, WIDTH + 0.012, '#22262f', 0, low + 0.19, 0);
  lamps(low + base * 0.52);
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
          draw(s, car.kind, color);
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
