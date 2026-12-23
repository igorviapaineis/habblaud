// Área externa em 3D: gramado, calçada, rua, árvores e o que mais o layout espalha em volta do prédio, com os lotes vazios
// (deck, guarda-sóis e a fachada que fecha o corredor). As mesmas posições da vista em pixel art.
import { BufferAttribute, type BufferGeometry, Color, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE } from '../art/api';
import { mix } from '../art/core/color';
import { hash32, mulberry32 } from '../../../shared/hash';
import { CORRIDOR_Y, SOUTH_Y } from '../world/constants';
import { layoutExterior, slotShell, type SlotShell } from '../world/layout/exterior';
import type { AreaLayout, ExteriorProp, FloorPatch, TileRect } from '../world/layout/types';
import { type Finish, levels, paint, Palette, release, Shape } from './shape';
import { type Ground, groundOf, patch } from './surface';

/** Quanto a rua e a calçada seguem além do terreno, até sumir na névoa. */
const BEYOND = 220;
const GREENS = ['#4f8a45', '#5f9d4f', '#457f3e', '#6fa655'];
const BLOOMS = ['#f2c14e', '#e47aa8', '#ffffff', '#e2604f', '#8f7fd6'];

/** Bola irregular, de poucas faces e sombreado macio: copa de árvore, arbusto, pedra. */
export function lump(r: number, detail: number, rough: number, rnd: () => number): BufferGeometry {
  const ico = new IcosahedronGeometry(r, detail);
  ico.deleteAttribute('uv');
  ico.deleteAttribute('normal');
  const g = mergeVertices(ico);
  ico.dispose();
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const k = 1 + (rnd() - 0.5) * rough;
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  g.setAttribute('uv', new BufferAttribute(new Float32Array(p.count * 2), 2));
  return g;
}

type PropKind = Exclude<ExteriorProp['kind'], 'paving'>;

const PROPS: Record<PropKind, (s: Shape, rnd: () => number) => void> = {
  tree: (s, rnd) => {
    const h = 1.5 + rnd() * 0.4;
    s.cyl(0.1, 0.17, h, '#7a5638', 0, 0, 0, 'matte', undefined, 7);
    const c = GREENS[Math.floor(rnd() * 4)];
    for (let i = 0; i < 6; i++) {
      const a = i * 2.4 + rnd();
      const out = i ? 0.42 + rnd() * 0.2 : 0;
      s.add(lump(i ? 0.52 + rnd() * 0.16 : 0.85, 2, 0.2, rnd), mix(c, i % 2 ? '#8fc46a' : '#2f6634', rnd() * 0.3), 'leaf', Math.cos(a) * out, h + 0.45 + (i ? rnd() * 0.75 - 0.1 : 0.3), Math.sin(a) * out);
    }
  },
  pine: (s, rnd) => {
    s.cyl(0.08, 0.13, 0.6, '#6b4a34', 0, 0, 0, 'matte', undefined, 6);
    for (let i = 0; i < 4; i++) s.cyl(0.02, 0.86 - i * 0.18, 0.95, mix('#3a6e46', '#5f9560', i * 0.18 + rnd() * 0.1), 0, 0.42 + i * 0.52, 0, 'leaf', { ry: rnd() * 3 }, 9);
  },
  bush: (s, rnd) => {
    for (let i = 0; i < 3; i++) s.add(lump(0.3 + rnd() * 0.12, 2, 0.24, rnd), GREENS[(i + 1) % 4], 'leaf', (i - 1) * 0.28, 0.24 + rnd() * 0.08, (rnd() - 0.5) * 0.2);
    for (let i = 0; i < 5; i++) s.ball(0.035, BLOOMS[Math.floor(rnd() * 5)], (rnd() - 0.5) * 0.7, 0.42 + rnd() * 0.16, 0.12 + rnd() * 0.14, 'matte', undefined, 5);
  },
  flowers: (s, rnd) => {
    s.box(1.7, 0.09, 0.6, '#7a5a3e', 0, 0, 0);
    for (let i = 0; i < 22; i++) {
      const [x, z, h] = [(rnd() - 0.5) * 1.5, (rnd() - 0.5) * 0.42, 0.16 + rnd() * 0.14];
      s.cyl(0.004, 0.05, h, GREENS[i % 4], x, 0.08, z, 'leaf', undefined, 4).ball(0.052, BLOOMS[Math.floor(rnd() * 5)], x, 0.1 + h, z, 'matte', { sy: 0.65 }, 5);
    }
  },
  hedge: (s, rnd) => {
    for (let i = 0; i < 4; i++) s.add(lump(0.36, 2, 0.16, rnd), GREENS[i % 4], 'leaf', -0.75 + i * 0.5, 0.3, 0, { sx: 1, sz: 0.85 });
  },
  lamp: (s) => {
    s.cyl(0.05, 0.08, 2.7, '#3a4150', 0, 0, 0, 'gloss', undefined, 8).cyl(0.13, 0.16, 0.12, '#3a4150', 0, 0, 0, 'gloss', undefined, 10);
    s.cyl(0.2, 0.13, 0.3, '#fff0cf', 0, 2.7, 0, 'glow', undefined, 10).cyl(0.05, 0.25, 0.12, '#3a4150', 0, 3, 0, 'gloss', undefined, 10);
  },
  bench: (s) => bench(s),
  rock: (s, rnd) => void s.add(lump(0.34, 1, 0.3, rnd), '#a7a49c', 'matte', 0, 0.14, 0, { sy: 0.65 }).add(lump(0.18, 1, 0.3, rnd), '#97948d', 'matte', 0.38, 0.08, 0.1, { sy: 0.7 }),
  parasol: (s, rnd) => {
    const c = ['#d3604f', '#3f7fb8', '#e5b34c'][Math.floor(rnd() * 3)];
    s.cyl(0.5, 0.5, 0.045, '#d9b48a', 0, 0.68, 0, 'wood', undefined, 18).cyl(0.035, 0.035, 2.2, '#f4ede0', 0, 0, 0, 'gloss', undefined, 8).cyl(0.24, 0.28, 0.06, '#8d95a1', 0, 0, 0, 'gloss', undefined, 14);
    s.cyl(0.02, 1.12, 0.42, c, 0, 1.92, 0, 'fabric', undefined, 8).cyl(0.02, 0.4, 0.15, '#fff6e6', 0, 2.2, 0, 'fabric', undefined, 8);
    for (const a of [0.5, 2.6, 4.7]) s.at(Math.sin(a) * 0.86, 0, Math.cos(a) * 0.86, a + Math.PI, () => void s.box(0.42, 0.05, 0.42, '#b57a48', 0, 0.4, 0, 'wood').box(0.42, 0.42, 0.05, '#b57a48', 0, 0.45, -0.19, 'wood').box(0.05, 0.4, 0.38, '#8a5a3c', -0.17, 0, 0, 'wood').box(0.05, 0.4, 0.38, '#8a5a3c', 0.17, 0, 0, 'wood'));
  },
  totem: (s) => void s.box(0.95, 0.16, 0.42, '#8d95a1', 0, 0, 0, 'matte').box(0.78, 1.75, 0.2, '#2f3b52', 0, 0.14, 0, 'gloss', undefined, 0.03),
};

/** Banco de ripas de 2 tiles, de frente para +Z. */
export function bench(s: Shape): void {
  for (let i = 0; i < 4; i++) s.box(1.8, 0.045, 0.1, '#b57a48', 0, 0.42, -0.15 + i * 0.12, 'wood');
  for (let i = 0; i < 3; i++) s.box(1.8, 0.09, 0.04, '#b57a48', 0, 0.54 + i * 0.13, -0.25 - i * 0.02, 'wood');
  for (const x of [-0.75, 0.75]) s.box(0.06, 0.42, 0.44, '#4a5160', x, 0, 0.02, 'gloss').box(0.06, 0.5, 0.05, '#4a5160', x, 0.4, -0.27, 'gloss', { rx: -0.1 });
}

const VARIANTS = 4;
const models = new Map<string, Map<Finish, BufferGeometry>>();
function model(kind: PropKind, variant: number): Map<Finish, BufferGeometry> {
  const key = `${kind}:${variant}`;
  let m = models.get(key);
  if (!m) {
    const s = new Shape();
    PROPS[kind](s, mulberry32(hash32(key)));
    models.set(key, (m = s.geometries()));
  }
  return m;
}

/** Fachada e mureta de um lote vazio, como uma área só de paredes (area.ts sabe desenhá-la). */
export function shellLayout(shell: SlotShell): AreaLayout {
  const rect: TileRect = { x: shell.rect.x, y: CORRIDOR_Y - 2, w: shell.rect.w, h: SOUTH_Y - CORRIDOR_Y + 3 };
  return { id: `shell:${shell.slot}`, kind: 'corridor', rect, floors: [], rugs: [], walls: shell.walls.filter((w) => w.kind !== 'cap'), wallItems: shell.windows, furniture: [], spots: [], walkable: [] };
}

export class Exterior {
  readonly root = new Group();
  readonly palette = new Palette();
  /** Luminárias da calçada (x, z), para o halo da noite. */
  readonly lamps: { x: number; z: number }[] = [];
  readonly bounds: TileRect;
  private readonly instanced: InstancedMesh[] = [];

  /** `empty`: lotes sem sala; os outros ficam com a cerca viva fechada. */
  constructor(cols: number, empty: readonly number[]) {
    const out = layoutExterior(cols);
    this.bounds = out.bounds;
    const shells = empty.map((slot) => slotShell(slot, false));
    const free = new Set(empty);
    const props = [...out.props.filter((p) => p.whenRoom === undefined || !free.has(p.whenRoom)), ...shells.flatMap((s) => s.props)];
    const paving: FloorPatch[] = props.filter((p) => p.kind === 'paving').map((p) => ({ kind: 'sidewalk', x: p.x, y: p.y, w: 2 * TILE, h: 2 * TILE, seed: 0 }));
    this.floors([...out.floors, ...shells.flatMap((s) => s.floors), ...paving], out);
    this.place(props);
  }

  private floors(floors: readonly FloorPatch[], out: ReturnType<typeof layoutExterior>): void {
    const { bounds } = out;
    const byKind = new Map<Ground, BufferGeometry[]>();
    const add = (kind: Ground, x: number, z: number, w: number, d: number, y: number) => byKind.set(kind, [...(byKind.get(kind) ?? []), patch(x, z, w, d, groundOf(kind).span, '#ffffff', y)]);
    const s = new Shape();
    for (const f of floors) {
      const [x, z, w, d] = [f.x / TILE, f.y / TILE, f.w / TILE, f.h / TILE];
      const whole = w >= bounds.w;
      if (f.kind === 'grass') add('grass', x - BEYOND, z - BEYOND, w + BEYOND * 2, d + BEYOND * 2, -0.07);
      else if (f.kind === 'street') add('street', x - BEYOND, z, w + BEYOND * 2, d, -0.055);
      else add(f.kind, whole ? x - BEYOND : x, z, whole ? w + BEYOND * 2 : w, d, f.kind === 'wood' ? 0.004 : -0.02);
    }
    // meio-fio e a faixa tracejada
    const z0 = out.streetY / TILE;
    const z1 = z0 + out.streetH / TILE;
    const [cx, len] = [bounds.x + bounds.w / 2, bounds.w + BEYOND * 2];
    for (const z of [z0 - 0.07, z1 + 0.07]) s.slab(len, 0.05, 0.14, '#c3bcae', cx, -0.06, z);
    for (let x = bounds.x - 60; x < bounds.x + bounds.w + 60; x += 2.4) s.slab(1.2, 0.004, 0.13, '#f2cf63', x, -0.054, (z0 + z1) / 2);
    for (const [kind, list] of byKind) {
      const g = groundOf(kind);
      const m = new Mesh(mergeGeometries(list)!, this.palette.add(new MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, roughness: g.roughness, vertexColors: true })));
      for (const x of list) x.dispose();
      m.receiveShadow = true;
      this.root.add(m);
    }
    this.root.add(s.build(this.palette, false));
  }

  private place(props: readonly ExteriorProp[]): void {
    const groups = new Map<string, ExteriorProp[]>();
    for (const p of props) {
      if (p.kind === 'paving') continue;
      if (p.kind === 'lamp') this.lamps.push({ x: p.x / TILE, z: p.y / TILE });
      const v = ['lamp', 'bench', 'totem'].includes(p.kind) ? 0 : p.seed % VARIANTS;
      const key = `${p.kind}:${v}`;
      groups.set(key, [...(groups.get(key) ?? []), p]);
    }
    const [at, turn, size, up] = [new Vector3(), new Quaternion(), new Vector3(), new Vector3(0, 1, 0)];
    const mat = new Matrix4();
    for (const [key, list] of groups) {
      const [kind, v] = key.split(':') as [PropKind, string];
      for (const [finish, geo] of model(kind, Number(v))) {
        const mesh = levels(new InstancedMesh(geo, this.palette.get(finish), list.length), 0.16);
        list.forEach((p, i) => {
          const rnd = mulberry32(p.seed);
          const natural = kind === 'tree' || kind === 'pine' || kind === 'bush' || kind === 'rock';
          const k = natural ? 0.85 + rnd() * 0.35 : 1;
          turn.setFromAxisAngle(up, natural || kind === 'parasol' ? rnd() * Math.PI * 2 : 0);
          mesh.setMatrixAt(i, mat.compose(at.set(p.x / TILE, -0.03, p.y / TILE), turn, size.set(k, k, k)));
        });
        mesh.castShadow = mesh.receiveShadow = finish !== 'glow';
        this.instanced.push(mesh);
        this.root.add(mesh);
      }
    }
    // a marca no totem da entrada
    const totem = props.find((p) => p.kind === 'totem');
    if (!totem) return;
    const map = paint(160, 340, (c) => {
      c.fillStyle = '#2f3b52';
      c.fillRect(0, 0, 160, 340);
      c.fillStyle = '#ffcf3a';
      c.fillRect(26, 40, 108, 8);
      c.fillStyle = '#fff6e2';
      c.font = "600 54px 'Pixelify Sans', system-ui, sans-serif";
      c.textBaseline = 'middle';
      c.translate(80, 190);
      c.rotate(-Math.PI / 2);
      c.textAlign = 'center';
      c.fillText('Habblaud', 0, 0, 260);
    });
    for (const side of [0, Math.PI]) {
      const g = patch(-0.36, -0.82, 0.72, 1.64, 1);
      const uv = g.getAttribute('uv');
      const p = g.getAttribute('position');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 0.72 + 0.5, 0.5 - p.getZ(i) / 1.64);
      g.rotateX(Math.PI / 2);
      g.translate(0, 0.98, 0.102);
      g.rotateY(side);
      g.translate(totem.x / TILE, 0, totem.y / TILE);
      this.root.add(new Mesh(g, this.palette.add(new MeshStandardMaterial({ map, roughness: 0.4 }))));
    }
  }

  dispose(): void {
    // as geometrias dos modelos são divididas entre as montagens: só as malhas próprias são liberadas
    for (const m of this.instanced) {
      m.removeFromParent();
      m.dispose();
    }
    release(this.root);
    this.root.removeFromParent();
    this.palette.dispose();
  }
}

/** Cor do céu e da névoa, antes da luz da hora. */
export const SKY = new Color('#b9dcea');
