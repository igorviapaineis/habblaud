// Montagem dos modelos da vista em 3D: formas simples pintadas por vértice e juntadas por acabamento. Uma área inteira
// de móveis vira uma malha por acabamento (poucas chamadas de desenho), e nenhum modelo vem de arquivo.
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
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
import { mulberry32 } from '../../../shared/hash';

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
const finishes = new Map<Finish, MeshStandardMaterial>();

/** O modelo de cada acabamento (a cor é do vértice). Quem desenha usa a cópia da sua `Palette`. */
function finish(kind: Finish): MeshStandardMaterial {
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
 * Materiais de uma área, da rua ou de um personagem: as texturas são as mesmas para todos, mas a luz (`tint`) é de cada
 * um. É assim que uma sala apaga sem apagar a vizinha, e sem lâmpada na cena.
 */
export class Palette {
  private readonly mats = new Map<Finish, MeshStandardMaterial>();
  private readonly own: MeshStandardMaterial[] = [];
  private readonly light = new Color(1, 1, 1);

  get(kind: Finish): MeshStandardMaterial {
    let m = this.mats.get(kind);
    if (!m) {
      this.mats.set(kind, (m = finish(kind).clone()));
      m.color.copy(this.light);
    }
    return m;
  }

  /** Material feito só para esta área (piso, papel de parede): segue a mesma luz. */
  add(m: MeshStandardMaterial): MeshStandardMaterial {
    m.color.copy(this.light);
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
      const mesh = new Mesh(g, this.get(kind));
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
    const list = this.parts.get(kind);
    if (list) list.push(g);
    else this.parts.set(kind, [g]);
    return this;
  }

  /** Caixa de cantos arredondados (vivos no que é fino, onde a curva nem se vê); `y` é a base. */
  box(w: number, h: number, d: number, color: string, x: number, y: number, z: number, kind: Finish = 'matte', t?: Turn, r = Math.min(0.035, Math.min(w, h, d) * 0.32)): this {
    if (Math.min(w, h, d) < 0.045) return this.slab(w, h, d, color, x, y, z, kind, t);
    return this.add(new RoundedBoxGeometry(w, h, d, 1, r), color, kind, x, y + h / 2, z, t);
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
        for (let i = 0; i < p.count; i++) {
          const o = (at + i) * 4;
          for (let k = 0; k < 3; k++) {
            normal[o + k] = Math.round(nn.array[i * 3 + k] * 127);
            rgba[o + k] = Math.round(c.array[i * 3 + k] * 255);
          }
          rgba[o + 3] = 255;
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

/** Libera a memória de vídeo das geometrias de um modelo; os materiais são da `Palette`, e as texturas, de quem as fez. */
export function release(root: Object3D): void {
  root.traverse((o) => {
    if (o instanceof Mesh) (o.geometry as BufferGeometry).dispose();
  });
}
