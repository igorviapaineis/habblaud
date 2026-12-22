// Montagem dos modelos do protótipo 3D: formas simples pintadas por vértice e juntadas por acabamento. Uma sala inteira
// de móveis vira uma malha por acabamento (poucas chamadas de desenho), e nenhum modelo vem de arquivo.
import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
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
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../../../shared/hash';

export type Finish = 'matte' | 'fabric' | 'wood' | 'gloss' | 'metal' | 'leaf' | 'glow';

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

const finishes = new Map<Finish, MeshStandardMaterial>();

/** Material de cada acabamento: um só para a página inteira (a cor é do vértice). */
export function finish(kind: Finish): MeshStandardMaterial {
  let m = finishes.get(kind);
  if (m) return m;
  m = new MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  if (kind === 'fabric') {
    m.roughness = 1;
    m.bumpMap = paint(64, 64, weave, true);
    m.bumpScale = 0.3;
  } else if (kind === 'wood') {
    m.roughness = 0.48;
    m.map = paint(256, 256, grain, true);
  } else if (kind === 'gloss') m.roughness = 0.22;
  else if (kind === 'metal') {
    m.roughness = 0.32;
    m.metalness = 0.85;
  } else if (kind === 'leaf') {
    m.roughness = 0.6;
    m.side = DoubleSide;
  } else if (kind === 'glow') {
    m.emissive = new Color('#ffcf8a');
    m.emissiveIntensity = 1.1;
  }
  finishes.set(kind, m);
  return m;
}

const tint = new Color();

export class Shape {
  private readonly parts = new Map<Finish, BufferGeometry[]>();
  private base = new Matrix4();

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
    const list = this.parts.get(kind);
    if (list) list.push(g);
    else this.parts.set(kind, [g]);
    return this;
  }

  /** Caixa de cantos arredondados; `y` é a base. */
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, r = Math.min(0.035, Math.min(w, h, d) * 0.32)): this {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, r), color, kind, x, y + h / 2, z, t);
  }

  /** Caixa de cantos vivos, para o que é miúdo e repetido (livros, papéis); `y` é a base. */
  slab(w: number, h: number, d: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn): this {
    return this.add(new BoxGeometry(w, h, d), color, kind, x, y + h / 2, z, t);
  }

  /** Cilindro (ou cone cortado); `y` é a base. */
  cyl(top: number, bottom: number, h: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, seg = 20): this {
    return this.add(new CylinderGeometry(top, bottom, h, seg), color, kind, x, y + h / 2, z, t);
  }

  ball(r: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, seg = 18): this {
    return this.add(new SphereGeometry(r, seg, Math.ceil(seg * 0.7)), color, kind, x, y, z, t);
  }

  build(): Group {
    const out = new Group();
    for (const [kind, list] of this.parts) {
      const g = mergeGeometries(list);
      for (const p of list) p.dispose();
      if (!g) continue;
      const mesh = new Mesh(g, finish(kind));
      mesh.castShadow = kind !== 'glow';
      mesh.receiveShadow = kind !== 'glow';
      out.add(mesh);
    }
    this.parts.clear();
    return out;
  }
}

/** Libera a memória de vídeo de um modelo; os acabamentos são da página toda e ficam. */
export function release(root: Object3D): void {
  const shared = new Set(finishes.values());
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return;
    (o.geometry as BufferGeometry).dispose();
    const m = o.material as MeshStandardMaterial;
    if (shared.has(m)) return;
    m.map?.dispose();
    m.dispose();
  });
}
