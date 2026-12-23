// Plantas da rua: folhas fotografadas em cartões recortados (tiles/foliage.webp), presas a um tronco desenhado. A normal de
// cada cartão aponta para fora da copa, não para onde ele está virado: é o que faz centenas de cartões parecerem um volume só.
import { BufferAttribute, BufferGeometry, Color, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { kitOf } from './assets';
import { tube } from './figure';
import type { Palette, Shape } from './shape';

/** Casas da textura: [coluna, linha, fração do lado]. */
const CELLS = { tree: [0, 0, 0.5], bush: [0.5, 0, 0.5], pine: [0, 0.5, 0.5], gazania: [0.5, 0.5, 0.25], periwinkle: [0.75, 0.5, 0.25], empodium: [0.5, 0.75, 0.25], dandelion: [0.75, 0.75, 0.25] } as const;
type Cell = keyof typeof CELLS;
const BLOOMS: readonly Cell[] = ['gazania', 'periwinkle', 'empodium', 'dandelion'];
/** Borda de cada casa que fica de fora: o filtro da textura não traz a vizinha. */
const PAD = 0.006;

const UP = new Vector3(0, 1, 0);

export class Foliage {
  private readonly pos: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly color: number[] = [];

  /**
   * Cartão de `w` por `h` virado para `face`, com o centro em `at`, girado `roll` em torno de `face`. `out` é a normal da luz.
   * Vai com os dois lados: assim o verso recebe a mesma luz da frente.
   */
  card(cell: Cell, at: Vector3, face: Vector3, roll: number, w: number, h: number, out: Vector3, tint: Color): this {
    const [u, v, size] = CELLS[cell];
    const turn = new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), face).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll));
    const corner = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]].map(([x, y]) => ({
      p: new Vector3(x * w, y * h, 0).applyQuaternion(turn).add(at),
      t: [u + PAD + (x + 0.5) * (size - PAD * 2), 1 - (v + PAD + (0.5 - y) * (size - PAD * 2))],
    }));
    for (const i of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
      this.pos.push(...corner[i].p.toArray());
      this.normal.push(...out.toArray());
      this.uv.push(...corner[i].t);
      this.color.push(tint.r, tint.g, tint.b);
    }
    return this;
  }

  /** Volume de folhas: `n` cartões na casca de um elipsoide. Embaixo e dentro é mais escuro. */
  puff(cell: 'tree' | 'bush', rnd: () => number, c: Vector3, r: Vector3, n: number, size: number, tint: Color, core = c): this {
    for (let i = 0; i < n; i++) {
      // espiral de Fibonacci: espalha por igual
      const y = 1 - ((i + 0.5) / n) * 2;
      const a = i * 2.39996 + rnd() * 0.6;
      const k = Math.sqrt(1 - y * y);
      const dir = new Vector3(Math.cos(a) * k, y, Math.sin(a) * k);
      const depth = 0.62 + rnd() * 0.36;
      const at = dir.clone().multiply(r).multiplyScalar(depth).add(c);
      const out = at.clone().sub(core).normalize().addScaledVector(UP, 0.25).normalize();
      const face = dir.clone().add(new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.9)).normalize();
      const s = size * (0.8 + rnd() * 0.45);
      this.card(cell, at, face, rnd() * 6.283, s, s, out, tint.clone().multiplyScalar((0.5 + 0.5 * depth) * (0.72 + 0.28 * (y * 0.5 + 0.5)) * (0.9 + rnd() * 0.2)));
    }
    return this;
  }

  get empty(): boolean {
    return !this.pos.length;
  }

  geometry(): BufferGeometry {
    const g = new BufferGeometry();
    for (const [name, list, size] of [['position', this.pos, 3], ['normal', this.normal, 3], ['uv', this.uv, 2], ['color', this.color, 3]] as const) g.setAttribute(name, new BufferAttribute(new Float32Array(list), size));
    return g;
  }
}

/** Material das folhas de um lugar. */
export const leafy = (palette: Palette): MeshStandardMaterial =>
  palette.add(new MeshStandardMaterial({ map: kitOf().foliage, vertexColors: true, roughness: 0.75, alphaTest: 0.5, alphaToCoverage: true }));

const BARK = '#7d6a58';
const shade = (rnd: () => number, base: string, spread: number): Color => {
  const c = new Color(base);
  const { h, s, l } = c.getHSL({ h: 0, s: 0, l: 0 });
  return c.setHSL(h + (rnd() - 0.5) * 0.03, s, l * (1 + (rnd() - 0.5) * spread));
};
const v = (x: number, y: number, z: number) => new Vector3(x, y, z);

/** Árvore de copa redonda, com uns 3,4 tiles de altura. */
export function tree(s: Shape, f: Foliage, rnd: () => number): void {
  const h = 1.35 + rnd() * 0.3;
  const lean = (rnd() - 0.5) * 0.16;
  s.add(tube([[0, 0, 0, 0.19, 0.19], [lean * 0.3, 0.14, 0, 0.13, 0.13], [lean * 0.7, h * 0.6, 0.02, 0.105, 0.105], [lean, h + 0.35, 0, 0.075, 0.075]], 9), BARK, 'wood', 0, 0, 0);
  const tint = shade(rnd, '#f4f6ec', 0.16).multiplyScalar(1.3);
  const core = v(lean, h + 0.75, 0);
  f.puff('tree', rnd, core, v(0.86, 0.8, 0.86), 40, 0.95, tint);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.257 + rnd() * 0.9;
    const reach = 0.6 + rnd() * 0.25;
    const at = v(lean + Math.cos(a) * reach, h + 0.3 + rnd() * 0.95, Math.sin(a) * reach);
    s.add(tube([[lean, h * 0.86, 0, 0.055, 0.055], [(lean + at.x) / 2, h + 0.12, at.z * 0.55, 0.04, 0.04], [at.x, at.y, at.z, 0.02, 0.02]], 6), BARK, 'wood', 0, 0, 0);
    f.puff('tree', rnd, at, v(0.56, 0.46, 0.56), 18, 0.74, tint, core);
  }
}

/** Rodas de ramos caídos em volta do eixo, menores para cima, da altura `low` até `low + tall`. Devolve a ponta de cada ramo. */
function boughs(f: Foliage, rnd: () => number, low: number, tall: number, spread: number, rings: number, most: number, tint: Color): Vector3[] {
  const tips: Vector3[] = [];
  for (let i = 0; i < rings; i++) {
    const t = i / (rings - 1);
    const len = spread * ((1 - t) ** 0.85 + 0.18);
    const n = Math.round(most - t * (most - 5));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * 6.283 + i * 1.1 + rnd() * 0.35;
      const l = len * (0.86 + rnd() * 0.24);
      const drop = 0.34 - t * 0.75;
      // o ramo sai do tronco: a ponta da foto vai para fora
      const along = v(Math.cos(a), -drop, Math.sin(a)).normalize();
      const side = v(-Math.sin(a), 0, Math.cos(a));
      const face = side.clone().cross(along).normalize();
      if (face.y < 0) face.negate();
      const basis = new Quaternion().setFromUnitVectors(v(0, 0, 1), face);
      const flat = along.clone().applyQuaternion(basis.invert());
      const from = v(0, low + t * tall, 0);
      const out = v(Math.cos(a) * 0.8, 0.6, Math.sin(a) * 0.8).normalize();
      f.card('pine', along.clone().multiplyScalar(l * 0.5).add(from), face, Math.atan2(-flat.x, flat.y), l * 0.86, l, out, tint.clone().multiplyScalar(0.72 + t * 0.4 + rnd() * 0.12));
      tips.push(along.multiplyScalar(l * 0.88).add(from));
    }
  }
  const k = tall / 2.3;
  for (const a of [0, 1.05, 2.1]) f.card('pine', v(0, low + tall + 0.14 * k, 0), v(Math.cos(a), 0, Math.sin(a)), 0, 0.42 * k, 0.62 * k, UP, tint);
  return tips;
}

/** Pinheiro da rua, com uns 3 tiles. */
export function pine(s: Shape, f: Foliage, rnd: () => number): void {
  s.cyl(0.025, 0.12, 2.75, '#6b5442', 0, 0, 0, 'wood', undefined, 8);
  boughs(f, rnd, 0.42, 2.3, 1.12, 9, 9, shade(rnd, '#e6f2dc', 0.14).multiplyScalar(1.45));
}

/** Pinheiro de Natal, da altura da parede. Devolve a ponta dos ramos, para pendurar os enfeites. */
export function fir(s: Shape, f: Foliage, rnd: () => number): Vector3[] {
  s.cyl(0.008, 0.045, 1.6, '#4a3b2c', 0, 0.12, 0, 'wood', undefined, 8);
  return boughs(f, rnd, 0.4, 1.32, 0.58, 13, 12, new Color('#cfe8c4').multiplyScalar(1.35));
}

/** Galhos de pinheiro ao longo de um cordão que passa por `path`: festão e guirlanda. */
export function sprigs(f: Foliage, rnd: () => number, path: (u: number) => Vector3, n: number, size: number): void {
  const tint = new Color('#cfe8c4').multiplyScalar(1.25);
  for (let i = 0; i < n; i++) {
    const at = path((i + 0.5) / n);
    const a = i * 2.39996;
    // para cima, para a frente e para baixo, nunca para dentro da parede
    const out = v((rnd() - 0.5) * 0.7, Math.sin(a) * 0.8, 0.45 + rnd() * 0.5).normalize();
    f.card('pine', at.clone().addScaledVector(out, size * 0.2), out, rnd() * 6.283, size, size, out.clone().addScaledVector(UP, 0.4).normalize(), tint.clone().multiplyScalar(0.8 + rnd() * 0.35));
  }
}

/** Arbusto com algumas flores. */
export function bush(s: Shape, f: Foliage, rnd: () => number): void {
  const tint = shade(rnd, '#dfe6d6', 0.2).multiplyScalar(1.02);
  const core = v(0, 0.1, 0);
  for (let i = 0; i < 3; i++) f.puff('bush', rnd, v((i - 1) * 0.27, 0.22 + rnd() * 0.08, (rnd() - 0.5) * 0.2), v(0.34, 0.3, 0.34), 22, 0.42, tint, core);
  s.ball(0.22, '#2f3f1c', 0, 0.14, 0, 'leaf', { sx: 1.7, sy: 0.7 }, 8);
  const bloom = BLOOMS[Math.floor(rnd() * 4)];
  for (let i = 0; i < 9; i++) {
    const [a, y] = [rnd() * 6.283, 0.35 + rnd() * 0.6];
    const out = v(Math.cos(a) * Math.sqrt(1 - y * y), y, Math.sin(a) * Math.sqrt(1 - y * y));
    f.card(bloom, v(out.x * 0.6, 0.22 + out.y * 0.36, out.z * 0.4), out, rnd() * 6, 0.12, 0.12, out, new Color(1, 1, 1));
  }
}

/** Trecho de cerca viva aparada, de 2 tiles. */
export function hedge(s: Shape, f: Foliage, rnd: () => number): void {
  s.box(1.94, 0.46, 0.26, '#33441f', 0, 0, 0, 'leaf');
  const base = shade(rnd, '#dfe6d6', 0.1);
  const put = (x: number, y: number, z: number, face: Vector3, dark: number) =>
    f.card('bush', v(x, y, z), face.clone().add(v(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).multiplyScalar(0.55)).normalize(), rnd() * 6.283, 0.46, 0.46, face.clone().addScaledVector(UP, 0.35).normalize(), base.clone().multiplyScalar(dark * (0.88 + rnd() * 0.24)));
  for (let i = 0; i < 11; i++) {
    const x = -0.88 + i * 0.176;
    for (const side of [-1, 1]) for (const y of [0.1, 0.27, 0.43]) put(x + (rnd() - 0.5) * 0.1, y, side * 0.17, v(0, 0, side), 0.66 + y * 0.7);
    for (const z of [-0.1, 0.1]) put(x, 0.53, z, UP, 1.05);
  }
}

/** Canteiro florido de 1,7 tile. */
export function flowerbed(s: Shape, f: Foliage, rnd: () => number): void {
  s.box(1.7, 0.1, 0.6, '#5b4636', 0, 0, 0, 'matte', undefined, 0.04);
  const tint = shade(rnd, '#dfe6d6', 0.16).multiplyScalar(1.05);
  for (let i = 0; i < 9; i++) f.puff('bush', rnd, v(-0.72 + i * 0.18, 0.13, (rnd() - 0.5) * 0.24), v(0.14, 0.1, 0.16), 4, 0.27, tint, v(-0.72 + i * 0.18, 0, 0));
  const [a, b] = [Math.floor(rnd() * 4), Math.floor(rnd() * 4)];
  for (let i = 0; i < 30; i++) {
    const out = v((rnd() - 0.5) * 0.9, 1, (rnd() - 0.5) * 0.9 + 0.25).normalize();
    f.card(BLOOMS[i % 3 ? a : b], v((rnd() - 0.5) * 1.55, 0.23 + rnd() * 0.12, (rnd() - 0.5) * 0.46), out, rnd() * 6, 0.13, 0.13, out, new Color(1, 1, 1));
  }
}
