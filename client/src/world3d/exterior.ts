// Área externa em 3D: gramado, calçada, rua, árvores e o que mais o layout espalha em volta do prédio, com os lotes vazios
// (deck, guarda-sóis e a fachada que fecha o corredor). As mesmas posições da vista em pixel art.
import { BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, Vector3 } from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { TILE } from '../art/api';
import { hash32, mulberry32 } from '../../../shared/hash';
import { CORRIDOR_Y, SOUTH_Y } from '../world/constants';
import { layoutExterior, slotShell, type SlotShell } from '../world/layout/exterior';
import type { AreaLayout, ExteriorProp, FloorPatch, TileRect } from '../world/layout/types';
import { tube } from './figure';
import { bush, flowerbed, Foliage, hedge, leafy, pine, tree } from './foliage';
import { type Finish, levels, paint, Palette, release, Shape } from './shape';
import { type Ground, groundOf, patch, wideOf } from './surface';

/** Quanto a rua e a calçada seguem além do terreno, até sumir na névoa. */
const BEYOND = 220;

/** Pano do guarda-sol: oito gomos, com a barra caída. */
function canopy(r: number, h: number): BufferGeometry {
  const [N, RINGS] = [48, 6];
  const pos: number[] = [];
  const at = (i: number, j: number) => {
    const [a, t] = [(i / N) * Math.PI * 2, j / RINGS];
    const between = Math.abs(Math.sin(a * 4));
    const hem = j > RINGS;
    const k = hem ? r * (1 - between * 0.06) : r * t * (1 - between * 0.06 * t);
    return [Math.sin(a) * k, hem ? -0.1 : h * (1 - t ** 1.25) - between * 0.05 * t, Math.cos(a) * k];
  };
  for (let j = 0; j <= RINGS; j++) for (let i = 0; i < N; i++) for (const [x, y] of [[0, 0], [0, 1], [1, 1], [0, 0], [1, 1], [1, 0]]) pos.push(...at(i + x, j + y));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  const solid = mergeVertices(g, 1e-4);
  solid.computeVertexNormals();
  return solid;
}

type PropKind = Exclude<ExteriorProp['kind'], 'paving'>;

/** `f` recebe as folhas; o resto da peça vai em `s`. */
export const PROPS: Record<PropKind, (s: Shape, rnd: () => number, f: Foliage) => void> = {
  tree: (s, rnd, f) => tree(s, f, rnd),
  pine: (s, rnd, f) => pine(s, f, rnd),
  bush: (s, rnd, f) => bush(s, f, rnd),
  flowers: (s, rnd, f) => flowerbed(s, f, rnd),
  hedge: (s, rnd, f) => hedge(s, f, rnd),
  lamp: (s) => {
    s.prop('streetlamp', 0, 0, 0, { sx: 0.78 });
    // a lâmpada dentro da lanterna
    s.cyl(0.075, 0.055, 0.2, '#fff0cf', 0, 2.62, 0, 'glow', undefined, 10);
  },
  bench: (s) => bench(s),
  rock: (s, rnd) => void s.prop('rock', 0, -0.02, 0, { sx: 2.6 + rnd(), ry: rnd() * 6 }, '#e8e4da').prop('rock', 0.42, -0.02, 0.1, { sx: 1.5, ry: rnd() * 6 }, '#d8d4ca'),
  parasol: (s, rnd) => {
    const c = ['#b4553f', '#41698c', '#c99a45'][Math.floor(rnd() * 3)];
    s.prop('gardentable', 0, 0, 0, { sx: 1.15 });
    s.cyl(0.026, 0.026, 2.3, '#b98d5c', 0, 0, 0, 'wood', undefined, 12).cyl(0.24, 0.27, 0.07, '#5c6068', 0, 0, 0, 'matte', undefined, 24).ball(0.045, '#b98d5c', 0, 2.33, 0, 'wood', undefined, 12);
    // pano esticado entre oito varetas: a borda desce no meio de cada gomo
    s.add(canopy(1.22, 0.46), c, 'fabric', 0, 1.86, 0);
    for (let i = 0; i < 8; i++) s.at(0, 0, 0, i * 0.785, () => void s.add(tube([[0, 2.29, 0.05, 0.009, 0.009], [0, 1.85, 1.2, 0.007, 0.007]], 6), '#b98d5c', 'wood', 0, 0, 0));
    // neste modelo o encosto é que fica em +Z
    for (const a of [0.5, 2.6, 4.7]) s.prop('gardenchair', Math.sin(a) * 0.86, 0, Math.cos(a) * 0.86, { ry: a });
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
/** A marca do totem: uma textura só, por mais vezes que a rua seja montada. */
let brand: ReturnType<typeof paint> | null = null;
/** As folhas têm material próprio. */
type Part = Finish | 'foliage';
const models = new Map<string, Map<Part, BufferGeometry>>();
function model(kind: PropKind, variant: number): Map<Part, BufferGeometry> {
  const key = `${kind}:${variant}`;
  let m = models.get(key);
  if (!m) {
    const s = new Shape();
    const f = new Foliage();
    PROPS[kind](s, mulberry32(hash32(key)), f);
    m = new Map<Part, BufferGeometry>(s.geometries());
    const leaves = f.geometry();
    if (leaves.getAttribute('position').count) m.set('foliage', leaves);
    models.set(key, m);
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
  private leaves: MeshStandardMaterial | null = null;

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
      const m = new Mesh(mergeGeometries(list)!, this.palette.add(new MeshStandardMaterial({ map: g.map, normalMap: g.normalMap, roughness: g.roughness, vertexColors: true }), wideOf(kind)));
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
        const mesh = finish === 'foliage' ? new InstancedMesh(geo, (this.leaves ??= leafy(this.palette)), list.length) : levels(new InstancedMesh(geo, this.palette.get(finish), list.length), 0.08);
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
    const map = (brand ??= paint(160, 340, (c) => {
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
    }));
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
