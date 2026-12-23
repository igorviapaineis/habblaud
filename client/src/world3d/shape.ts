// Montagem dos modelos da vista em 3D: formas simples pintadas por vértice e juntadas por acabamento. Uma área inteira
// de móveis vira uma malha por acabamento (poucas chamadas de desenho), e nenhum modelo vem de arquivo.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  type DataTexture,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  Quaternion,
  RepeatWrapping,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
} from 'three';
import { mulberry32 } from '../../../shared/hash';
import { type Block, newPlace, placeIn } from './light';

export type Finish = 'matte' | 'fabric' | 'wood' | 'gloss' | 'metal' | 'leaf' | 'glow' | 'glass';

export interface Turn {
  rx?: number;
  ry?: number;
  rz?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** Textura desenhada em canvas; com `repeat`, ladrilha. */
export function paint(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = false): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
  return t;
}

/** Veios claros sobre branco: a cor da madeira vem do vértice. */
function grain(ctx: CanvasRenderingContext2D): void {
  const { width: w, height: h } = ctx.canvas;
  const rnd = mulberry32(7);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 90; i++) {
    const y = rnd() * h;
    const sway = (rnd() - 0.5) * 10;
    ctx.strokeStyle = `rgba(70,40,20,${0.03 + rnd() * 0.07})`;
    ctx.lineWidth = 0.6 + rnd() * 2.2;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.bezierCurveTo(w * 0.3, y + sway, w * 0.7, y - sway, w, y);
    ctx.stroke();
  }
}

/** Trama do tecido, para o relevo. */
function weave(ctx: CanvasRenderingContext2D): void {
  const { width: w, height: h } = ctx.canvas;
  const rnd = mulberry32(11);
  for (let y = 0; y < h; y += 2)
    for (let x = 0; x < w; x += 2) {
      const v = Math.floor(150 + rnd() * 70 + ((x + y) % 4 ? 0 : 35));
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 2, 2);
    }
}

const GLOW = 1.1;
/**
 * Aspereza de cada acabamento, no quarto canal da cor do vértice; zero é metal (light.ts). Fosco, brilhante e metal dividem
 * um material só, e uma pessoa, que é uma malha única, mostra o brilho certo em cada peça.
 */
const ROUGH: Record<Finish, number> = { matte: 0.75, fabric: 1, wood: 0.48, gloss: 0.22, metal: 0, leaf: 0.6, glow: 1, glass: 1 };
const shared = (kind: Finish): Finish => (kind === 'gloss' || kind === 'metal' ? 'matte' : kind);

/**
 * Caixa de quinas chanfradas, com normais macias: parece arredondada com 44 triângulos (a da biblioteca tem 108). A UV de
 * cada pedaço é a da face vizinha, de 0 a 1.
 */
export function bevelBox(w: number, h: number, d: number, r: number): BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const [pos, normal, uv] = [[] as number[], [] as number[], [] as number[]];
  /** Ponto da face do eixo `axis` no canto de sinais `s`. */
  const corner = (axis: number, s: readonly number[]) => ({ axis, s, at: half.map((v, k) => s[k] * (k === axis ? v : v - r)) });
  type Corner = ReturnType<typeof corner>;
  const tri = (face: number, a: Corner, b: Corner, c: Corner) => {
    const [p, q, o] = [new Vector3(...a.at), new Vector3(...b.at), new Vector3(...c.at)];
    // a caixa é convexa e centrada na origem: a face olha para fora se a normal aponta para longe do centro
    const out = q.clone().sub(p).cross(o.clone().sub(p)).dot(p) > 0;
    const [u, v] = face === 0 ? [2, 1] : face === 1 ? [0, 2] : [0, 1];
    for (const n of out ? [a, b, c] : [a, c, b]) {
      pos.push(...n.at);
      for (let k = 0; k < 3; k++) normal.push(k === n.axis ? n.s[k] : 0);
      uv.push(n.at[u] / (half[u] * 2) + 0.5, n.at[v] / (half[v] * 2) + 0.5);
    }
  };
  const quad = (face: number, a: Corner, b: Corner, c: Corner, e: Corner) => (tri(face, a, b, c), tri(face, a, c, e));
  const signs = [-1, 1];
  const put = (i: number, a: number, j: number, b: number, k: number, c: number) => {
    const s = [0, 0, 0];
    [s[i], s[j], s[k]] = [a, b, c];
    return s;
  };
  for (let i = 0; i < 3; i++) {
    const [j, k] = [(i + 1) % 3, (i + 2) % 3];
    for (const a of signs) {
      quad(i, ...([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([b, c]) => corner(i, put(i, a, j, b, k, c))) as [Corner, Corner, Corner, Corner]));
      // quina entre esta face e a do eixo seguinte
      for (const b of signs) quad(i, corner(i, put(i, a, j, b, k, -1)), corner(i, put(i, a, j, b, k, 1)), corner(j, put(i, a, j, b, k, 1)), corner(j, put(i, a, j, b, k, -1)));
    }
  }
  for (const x of signs) for (const y of signs) for (const z of signs) tri(1, corner(0, [x, y, z]), corner(1, [x, y, z]), corner(2, [x, y, z]));
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(normal), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  return g;
}

const finishes = new Map<Finish, MeshStandardMaterial>();

/** O modelo de cada acabamento (a cor é do vértice). Quem desenha usa a cópia da sua `Palette`. */
function finish(kind: Finish): MeshStandardMaterial {
  let m = finishes.get(kind);
  if (m) return m;
  m = new MeshStandardMaterial({ vertexColors: true });
  if (kind === 'fabric') {
    m.bumpMap = paint(64, 64, weave, true);
    m.bumpScale = 0.3;
  } else if (kind === 'wood') {
    m.map = paint(256, 256, grain, true);
  } else if (kind === 'leaf') m.side = DoubleSide;
  else if (kind === 'glow') {
    m.emissive = new Color('#ffcf8a');
    m.emissiveIntensity = GLOW;
  } else if (kind === 'glass') {
    m.roughness = 0.08;
    m.transparent = true;
    m.opacity = 0.3;
    m.depthWrite = false;
  }
  finishes.set(kind, m);
  return m;
}

/**
 * Materiais de uma área, da rua ou de um personagem: as texturas são as mesmas para todos, mas a luz (`tint`, sombra de
 * contato e luminárias) é de cada um. É assim que uma sala apaga sem apagar a vizinha, e sem lâmpada na cena.
 */
export class Palette {
  private readonly mats = new Map<Finish, MeshStandardMaterial>();
  private readonly own: MeshStandardMaterial[] = [];
  private readonly light = new Color(1, 1, 1);
  private readonly place = newPlace();

  get(finishKind: Finish): MeshStandardMaterial {
    const kind = shared(finishKind);
    let m = this.mats.get(kind);
    if (!m) {
      this.mats.set(kind, (m = finish(kind).clone()));
      m.color.copy(this.light);
      placeIn(m, this.place);
    }
    return m;
  }

  /** Mapa de alturas do lugar, com o canto em (x, z). Quem fez a textura a apaga. */
  heights(map: DataTexture, x: number, z: number, w: number, d: number): void {
    this.place.placeHeights.value = map;
    this.place.placeRect.value.set(x, z, 1 / w, 1 / d);
  }

  /** Lâmpada `i` do lugar; `step` e `more` a repetem para leste (os postes). */
  lamp(i: number, x: number, y: number, z: number, power: number, step = 0, more = 0): void {
    this.place.placeLamps.value[i]?.set(x, y, z, power);
    this.place.placeRow.value.set(step, more);
  }

  /** Quem anda por um lugar recebe a sombra e a luz dele. */
  follow(other: Palette): void {
    for (const k of Object.keys(this.place) as (keyof typeof this.place)[]) this.place[k].value = other.place[k].value;
  }

  /** Material feito só para esta área (piso, papel de parede): segue a mesma luz. */
  add(m: MeshStandardMaterial): MeshStandardMaterial {
    m.color.copy(this.light);
    placeIn(m, this.place);
    this.own.push(m);
    return m;
  }

  tint(c: Color): void {
    if (this.light.equals(c)) return;
    this.light.copy(c);
    for (const m of this.mats.values()) m.color.copy(c);
    for (const m of this.own) m.color.copy(c);
  }

  /** Força do que acende (abajur, letreiro): 0 apagado, 1 aceso. */
  power(k: number): void {
    const m = this.mats.get('glow');
    if (m) m.emissiveIntensity = GLOW * k;
  }

  /** Uma malha por acabamento, com geometrias que podem ser divididas entre vários modelos. */
  meshes(model: Map<Finish, BufferGeometry>, shadow = true): Group {
    const out = new Group();
    for (const [kind, g] of model) {
      const mesh = levels(new Mesh(g, this.get(kind)));
      const solid = kind !== 'glow' && kind !== 'glass';
      mesh.castShadow = shadow && solid;
      mesh.receiveShadow = solid;
      out.add(mesh);
    }
    return out;
  }

  dispose(): void {
    for (const m of this.mats.values()) m.dispose();
    for (const m of this.own) m.dispose();
  }
}

const tint = new Color();
const SEE_THROUGH = new Set<Finish>(['leaf', 'glow', 'glass']);

export class Shape {
  private readonly parts = new Map<Finish, BufferGeometry[]>();
  private base = new Matrix4();
  /** Ligado, anota o que cada peça ocupa visto de cima, para a sombra de contato. */
  blocks: Block[] | null = null;

  /** Desenha `fn` com a origem em (x, y, z), girada `ry` em torno da vertical. */
  at(x: number, y: number, z: number, ry: number, fn: () => void): this {
    const prev = this.base;
    this.base = prev.clone().multiply(new Matrix4().makeRotationY(ry).setPosition(x, y, z));
    fn();
    this.base = prev;
    return this;
  }

  /** Peça com o centro em (x, y, z). */
  add(geo: BufferGeometry, color: string, kind: Finish, x: number, y: number, z: number, t: Turn = {}): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const m = new Matrix4().compose(
      new Vector3(x, y, z),
      new Quaternion().setFromEuler(new Euler(t.rx ?? 0, t.ry ?? 0, t.rz ?? 0)),
      new Vector3(t.sx ?? 1, t.sy ?? 1, t.sz ?? 1),
    );
    g.applyMatrix4(m.premultiply(this.base));
    const n = g.getAttribute('position').count;
    const rgb = new Float32Array(n * 3);
    tint.set(color);
    for (let i = 0; i < n; i++) tint.toArray(rgb, i * 3);
    g.setAttribute('color', new BufferAttribute(rgb, 3));
    g.userData.rough = ROUGH[kind];
    if (this.blocks && !SEE_THROUGH.has(kind)) {
      g.computeBoundingBox();
      const { min, max } = g.boundingBox!;
      // o que está pendurado (copa de planta, cúpula do abajur) não encosta em nada
      if (min.y < 1) this.blocks.push({ x0: min.x, x1: max.x, z0: min.z, z1: max.z, top: max.y });
    }
    const list = this.parts.get(shared(kind));
    if (list) list.push(g);
    else this.parts.set(shared(kind), [g]);
    return this;
  }

  /** Caixa de cantos arredondados (vivos no que é fino, onde a curva nem se vê); `y` é a base. */
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, r = Math.min(0.035, Math.min(w, h, d) * 0.32)): this {
    if (Math.min(w, h, d) < 0.045) return this.slab(w, h, d, color, x, y, z, kind, t);
    return this.add(bevelBox(w, h, d, r), color, kind, x, y + h / 2, z, t);
  }

  /** Caixa de cantos vivos, para o que é miúdo e repetido (livros, papéis); `y` é a base. */
  slab(w: number, h: number, d: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn): this {
    return this.add(new BoxGeometry(w, h, d), color, kind, x, y + h / 2, z, t);
  }

  /** Cilindro (ou cone cortado); `y` é a base. */
  cyl(top: number, bottom: number, h: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, seg = 14): this {
    return this.add(new CylinderGeometry(top, bottom, h, seg), color, kind, x, y + h / 2, z, t);
  }

  ball(r: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, seg = 12): this {
    return this.add(new SphereGeometry(r, seg, Math.ceil(seg * 0.7)), color, kind, x, y, z, t);
  }

  /**
   * Uma geometria por acabamento, com os atributos no menor tipo que serve (20 bytes por vértice em vez de 44): o prédio
   * inteiro tem centenas de milhares deles. Esvazia a forma.
   */
  geometries(): Map<Finish, BufferGeometry> {
    const out = new Map<Finish, BufferGeometry>();
    for (const [kind, list] of this.parts) {
      const n = list.reduce((sum, g) => sum + g.getAttribute('position').count, 0);
      const pos = new Float32Array(n * 3);
      const normal = new Int8Array(n * 4);
      const rgba = new Uint8Array(n * 4);
      const uv = kind === 'wood' || kind === 'fabric' ? new Float32Array(n * 2) : null;
      let at = 0;
      for (const g of list) {
        const p = g.getAttribute('position');
        const nn = g.getAttribute('normal');
        const c = g.getAttribute('color');
        pos.set(p.array, at * 3);
        uv?.set(g.getAttribute('uv').array, at * 2);
        const rough = Math.round(g.userData.rough * 255);
        for (let i = 0; i < p.count; i++) {
          const o = (at + i) * 4;
          for (let k = 0; k < 3; k++) {
            normal[o + k] = Math.round(nn.array[i * 3 + k] * 127);
            rgba[o + k] = Math.round(c.array[i * 3 + k] * 255);
          }
          rgba[o + 3] = rough;
        }
        at += p.count;
        g.dispose();
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(pos, 3));
      g.setAttribute('normal', new BufferAttribute(normal, 4, true));
      g.setAttribute('color', new BufferAttribute(rgba, 4, true));
      if (uv) g.setAttribute('uv', new BufferAttribute(uv, 2));
      out.set(kind, g);
    }
    this.parts.clear();
    return out;
  }

  build(palette: Palette, shadow = true): Group {
    return palette.meshes(this.geometries(), shadow);
  }
}

/** De longe, a peça é desenhada só pela malha simplificada (index.ts decide). */
export const detail = { far: false };

/**
 * Junta os vértices que caem na mesma célula de `cell` tiles e devolve os triângulos que sobram (três índices cada). `group`
 * separa o que se move junto: dois ossos não dividem vértice. O que é fino mas comprido (haste, pé de mesa) fica como é: some
 * a largura, mas o comprimento ainda aparece de longe.
 */
export function simplify(pos: ArrayLike<number>, cell: number, group?: (i: number) => number): Uint32Array {
  const first = new Map<number, number>();
  const at = (i: number) => {
    const cut = (k: number) => Math.round(pos[i * 3 + k] / cell) + 8192;
    const key = ((cut(0) * 16384 + cut(2)) * 16384 + cut(1)) * 16 + (group?.(i) ?? 0);
    const seen = first.get(key);
    if (seen === undefined) first.set(key, i);
    return seen ?? i;
  };
  const long = (6 * cell) ** 2;
  const span = (i: number, j: number) => (pos[i * 3] - pos[j * 3]) ** 2 + (pos[i * 3 + 1] - pos[j * 3 + 1]) ** 2 + (pos[i * 3 + 2] - pos[j * 3 + 2]) ** 2;
  const out: number[] = [];
  for (let i = 0; i < pos.length / 3; i += 3) {
    const [a, b, c] = [at(i), at(i + 1), at(i + 2)];
    // cada canto guarda a cor e a normal dele (i) e ganha a posição do primeiro vértice da célula (a)
    if (a !== b && b !== c && a !== c) out.push(i, a, i + 1, b, i + 2, c);
    else if (Math.max(span(i, i + 1), span(i + 1, i + 2), span(i, i + 2)) > long) out.push(i, i, i + 1, i + 1, i + 2, i + 2);
  }
  return Uint32Array.from(out);
}

/**
 * Dois níveis de detalhe na mesma geometria: a malha simplificada vai depois da completa, e o trecho desenhado muda na hora
 * de desenhar. A sombra do sol usa sempre a simplificada: no mapa dela, o detalhe miúdo nem cabe.
 */
export function levels<T extends Mesh>(mesh: T, cell = 0.05): T {
  const g = mesh.geometry as BufferGeometry;
  if (!g.userData.fine) {
    const bone = g.getAttribute('skinIndex') as BufferAttribute | undefined;
    const pos = g.getAttribute('position').array;
    const fine = pos.length / 3;
    const pick = simplify(pos, cell, bone && ((i) => bone.getX(i)));
    for (const [name, a] of Object.entries(g.attributes) as [string, BufferAttribute][]) {
      const size = a.itemSize;
      const array = new (a.array.constructor as Float32ArrayConstructor)(a.array.length + (pick.length / 2) * size);
      array.set(a.array);
      for (let i = 0; i < pick.length; i += 2) {
        const from = pick[name === 'position' ? i + 1 : i];
        for (let k = 0; k < size; k++) array[(fine + i / 2) * size + k] = a.array[from * size + k];
      }
      g.setAttribute(name, new BufferAttribute(array, size, a.normalized));
    }
    g.userData.fine = fine;
    g.userData.coarse = pick.length / 2;
  }
  const { fine, coarse } = g.userData as { fine: number; coarse: number };
  const use = (far: boolean) => (far && coarse ? g.setDrawRange(fine, coarse) : g.setDrawRange(0, fine));
  use(false);
  mesh.onBeforeRender = () => use(detail.far);
  mesh.onBeforeShadow = () => use(true);
  return mesh;
}

/** Libera a memória de vídeo das geometrias de um modelo; os materiais são da `Palette`, e as texturas, de quem as fez. */
export function release(root: Object3D): void {
  root.traverse((o) => {
    if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
  });
}
