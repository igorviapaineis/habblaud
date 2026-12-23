// Personagem em 3D: uma pessoa pronta (assets.ts), com o movimento gravado que mais combina com a pose e, por cima dele, os
// ajustes que não vêm gravados: mãos no teclado, mão levantada, cabeça que acompanha. A troca de uma pose para outra é macia.
import { type AnimationAction, AnimationMixer, type Bone, Color, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, type SkinnedMesh, Sphere, Vector3 } from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Appearance, HeldItem, Pose } from '../art/api';
import { type Body, bodyOf, kitOf, leaveBody, standIn } from './assets';
import { type Actor, CAST, toneOf } from './cast';
import { DESK_H } from './furniture';
import { type Costume, drawCape, drawHat } from './season';
import { levels, Palette, release, Shape } from './shape';

/** Raio da cabeça com que os chapéus foram desenhados (season.ts). */
const HEAD = 0.175;

/** Onde o pulso vai: para o lado de fora do corpo (`x`), altura e para a frente, em metros. */
interface Reach {
  x: number;
  /** A partir do quadril; com `floor`, a partir do chão. */
  y: number;
  z: number;
  floor?: boolean;
  /** 0 = palma para dentro (segurando um copo), 1 = para baixo (no teclado). */
  palm: number;
  /** Para onde os dedos apontam: 0 = para a frente, 1 = para cima. */
  up: number;
}

/** O que a pose muda no movimento gravado. Ângulos em rad. */
export interface Tune {
  clip: 'idle' | 'sit' | 'walk' | 'talk';
  left: Reach | null;
  right: Reach | null;
  lean: number;
  twist: number;
  nod: number;
  turn: number;
  lift: number;
}

const at = (x: number, y: number, z: number, palm = 0, up = 0): Reach => ({ x, y, z, palm, up });

/** Ajustes da pose no instante `t` (s). Pura. */
export function tune(pose: Pose, seated: boolean, held: HeldItem, t: number): Tune {
  const o: Tune = { clip: seated ? 'sit' : 'idle', left: null, right: null, lean: 0, twist: 0, nod: 0, turn: 0, lift: 0 };
  const both = (x: number, y: number, z: number, palm = 0, up = 0) => {
    o.left = at(x, y, z, palm, up);
    o.right = at(x, y, z, palm, up);
  };
  const s = Math.sin;
  // sentado, as mãos descansam nas coxas (no movimento gravado elas conversam)
  if (seated) both(0.11, 0.09, 0.27, 1, -0.1);
  // com algo na mão, ela fica à frente do corpo
  if (held === 'box') both(0.17, 0.12, 0.3);
  else if (held !== 'none') o.right = at(0.2, seated ? 0.24 : 0.16, 0.27, 0, 0.1);
  switch (pose) {
    case 'walk':
    case 'run':
      o.clip = 'walk';
      if (pose === 'run') o.lean = 0.16;
      break;
    case 'type': {
      const key = (k: number): Reach => ({ x: 0.1 + s(t * 2.1 + k) * 0.025, y: DESK_H + 0.06 + Math.max(0, s(t * (15 + k) + k * 2)) * 0.012, z: 0.29, floor: true, palm: 1, up: -0.12 });
      Object.assign(o, { left: key(0), right: key(1.7), lean: 0.05, nod: 0.12 + s(t * 0.8) * 0.03, turn: s(t * 0.37) * 0.1 });
      break;
    }
    case 'raise_hand':
      Object.assign(o, { right: at(0.27 + s(t * 5.5) * 0.06, seated ? 0.98 : 1.02, 0.08, 0.5, 1), nod: -0.1, twist: -0.05 });
      break;
    case 'sleep':
      Object.assign(o, { left: { ...at(0.04, DESK_H + 0.07, 0.36, 1), floor: true }, right: { ...at(0.06, DESK_H + 0.07, 0.4, 1), floor: true }, lean: 0.42, nod: 0.5 + s(t * 1.1) * 0.03, turn: 0.2 });
      break;
    case 'read':
      both(0.11, seated ? 0.3 : 0.34, 0.3, 0.1, 0.3);
      Object.assign(o, { nod: 0.34, turn: s(t * 0.9) * 0.06 });
      break;
    case 'drink': {
      const sip = 0.5 + 0.5 * s(t * 1.1);
      Object.assign(o, { right: at(0.2 - sip * 0.13, 0.24 + sip * 0.34, 0.27 - sip * 0.08, 0, 0.1 + sip * 0.5), nod: -sip * 0.12 });
      break;
    }
    case 'groom':
      Object.assign(o, { right: at(0.13, 0.66 + s(t * 5) * 0.03, 0.14, 0.3, 0.9), nod: -0.05, turn: s(t * 0.8) * 0.2 });
      break;
    case 'use':
      Object.assign(o, { right: at(0.14, 0.36 + s(t * 6) * 0.02, 0.42, 0.8, 0.1), nod: 0.12 });
      break;
    case 'talk':
      if (!seated) o.clip = 'talk';
      else Object.assign(o, { right: at(0.24 + s(t * 2.3) * 0.05, 0.27 + s(t * 3.1) * 0.05, 0.28, 0.2, 0.3), left: at(0.22, 0.2 + s(t * 2.7 + 1) * 0.04, 0.26, 0.4, 0.1), nod: s(t * 1.7) * 0.05 });
      break;
    case 'stretch':
    case 'cheer': {
      const hop = pose === 'cheer';
      both(0.3 + s(t * (hop ? 9 : 1.6)) * 0.05, 1.04 + s(t * (hop ? 9 : 1.6)) * 0.04, 0.02, 0.5, 1);
      Object.assign(o, { lean: -0.08, nod: -0.22, lift: hop && !seated ? Math.abs(s(t * 7)) * 0.06 : 0 });
      break;
    }
    case 'wait':
      if (held !== 'none') break;
      // braços cruzados: cada pulso no cotovelo do outro lado
      Object.assign(o, { left: at(-0.1, 0.27, 0.23, 0.6, 0.2), right: at(-0.12, 0.31, 0.26, 0.6, 0.2), lean: -0.05 });
      break;
    case 'sulk':
      Object.assign(o, { nod: 0.42, lean: 0.12 });
      break;
    case 'game':
      both(0.09 + s(t * 11) * 0.004, 0.22 + s(t * 13) * 0.006, 0.29, 0.6, 0.1);
      Object.assign(o, { lean: 0.14, turn: s(t * 1.7) * 0.08, twist: s(t * 1.3) * 0.06 });
      break;
    case 'play': {
      // o braço da raquete vai e volta no tempo da bola (1,1 s por troca)
      const swing = s(t * 5.7);
      Object.assign(o, { right: at(0.3 - swing * 0.26, 0.24 + swing * 0.1, 0.38, 0, 0.1), left: at(0.3, 0.16, 0.2, 0.7), lean: 0.2, twist: swing * 0.22 });
      break;
    }
    case 'rps':
      o.right = held === 'none' ? at(0.14, 0.2 + Math.abs(s(t * 5)) * 0.16, 0.32) : at(0.12, 0.28, 0.44);
      o.left = at(0.1, 0.16, 0.24, 1);
      break;
    case 'laugh':
      Object.assign(o, { right: at(0.02, 0.14, 0.2, 0.2), lean: -0.05 + s(t * 16) * 0.025, nod: -0.2 + s(t * 16) * 0.04 });
      break;
  }
  return o;
}

function heldModel(item: HeldItem, skin: string): Shape | null {
  const s = new Shape();
  switch (item) {
    case 'coffee':
    case 'water':
      s.cyl(0.042, 0.034, 0.1, item === 'coffee' ? '#f4f1ea' : '#9fd0f0', 0, -0.05, 0.01, 'gloss', undefined, 20).cyl(0.036, 0.036, 0.004, item === 'coffee' ? '#3f2414' : '#c9e6f7', 0, 0.044, 0.01, 'gloss', undefined, 16);
      break;
    case 'papers':
    case 'book':
      s.slab(0.24, 0.012, 0.18, item === 'book' ? '#8f3a32' : '#fbfaf6', 0.11, 0, 0.05, 'matte', { rx: 0.4 });
      if (item === 'book') s.slab(0.225, 0.014, 0.165, '#fbf5e6', 0.11, 0.008, 0.05, 'matte', { rx: 0.4 });
      break;
    case 'laptop':
      s.box(0.34, 0.016, 0.23, '#aeb4bd', 0.13, -0.03, 0.05, 'metal').box(0.34, 0.22, 0.012, '#aeb4bd', 0.13, -0.02, 0.17, 'metal', { rx: 0.25 }).slab(0.31, 0.19, 0.004, '#7fb4e6', 0.13, -0.005, 0.16, 'gloss', { rx: 0.25 });
      break;
    case 'phone':
      s.box(0.07, 0.15, 0.008, '#16181d', 0, -0.02, 0.02, 'gloss');
      break;
    case 'box':
      s.box(0.34, 0.24, 0.28, '#b98d5c', 0.17, -0.1, 0.06, 'matte').slab(0.342, 0.03, 0.06, '#dcc7a2', 0.17, 0.025, 0.201);
      break;
    case 'paddle':
      s.cyl(0.014, 0.014, 0.1, '#c48d5a', 0, 0, 0.05, 'wood', { rx: Math.PI / 2 }, 8).cyl(0.085, 0.085, 0.02, '#c0392f', 0, 0.04, 0.17, 'matte', { rz: Math.PI / 2 }, 24);
      break;
    case 'popcorn':
      s.cyl(0.07, 0.052, 0.13, '#d64f4f', 0.03, -0.06, 0.03, 'gloss', undefined, 18);
      for (let i = 0; i < 14; i++) s.ball(0.02, i % 3 ? '#fff3c9' : '#ffe08a', 0.03 + Math.cos(i * 2.4) * 0.045, 0.075 + (i % 3) * 0.013, 0.03 + Math.sin(i * 2.4) * 0.045, 'matte', undefined, 6);
      break;
    case 'controller':
      s.box(0.15, 0.03, 0.08, '#2f3440', 0.1, 0, 0.03, 'gloss').ball(0.03, '#2f3440', 0.03, 0, 0.01, 'gloss', undefined, 10).ball(0.03, '#2f3440', 0.17, 0, 0.01, 'gloss', undefined, 10).ball(0.01, '#e05a5a', 0.14, 0.03, 0.04, 'gloss', undefined, 6).ball(0.01, '#5fd07a', 0.06, 0.03, 0.04, 'gloss', undefined, 6);
      break;
    // a mão da rodada aparece maior que a do corpo, para dar para ler de cima
    case 'rock':
      s.ball(0.075, skin, 0, 0, 0.03, 'skin', { sy: 0.85 }, 14);
      break;
    case 'paper':
      s.box(0.12, 0.025, 0.16, skin, 0, 0, 0.07, 'skin');
      break;
    case 'scissors':
      s.ball(0.055, skin, 0, 0, 0.02, 'skin', undefined, 12).cyl(0.014, 0.014, 0.14, skin, 0.03, -0.07, 0.11, 'skin', { rx: Math.PI / 2, rz: -0.35 }, 8).cyl(0.014, 0.014, 0.14, skin, -0.03, -0.07, 0.11, 'skin', { rx: Math.PI / 2, rz: 0.35 }, 8);
      break;
    case 'lipstick':
      s.cyl(0.013, 0.013, 0.05, '#2f3440', 0, 0, 0.03, 'gloss', undefined, 8).cyl(0.004, 0.011, 0.025, '#b3283f', 0, 0.05, 0.03, 'gloss', undefined, 8);
      break;
    case 'comb':
      s.slab(0.02, 0.15, 0.035, '#33363d', 0, -0.02, 0.03, 'gloss');
      break;
    default:
      return null;
  }
  return s;
}

/**
 * Tinge a roupa de cima com a cor do agente e leva a pele ao tom dele. O alfa da textura diz onde: cheio é pano (a dobra e a
 * costura vêm do claro e do escuro do original, medidos contra a média dele), metade é pele, zero fica como na foto.
 */
const DYE = {
  key: 'person',
  pars: 'uniform vec3 dye;\n  uniform vec3 tone;\n  uniform float dyeMean;',
  apply: /* glsl */ `#include <map_fragment>
  #ifdef USE_MAP
    float fold = dot(diffuseColor.rgb / max(diffuse, vec3(0.001)), vec3(0.2126, 0.7152, 0.0722)) / dyeMean;
    float worn = smoothstep(0.55, 0.95, sampledDiffuseColor.a);
    vec3 bare = diffuseColor.rgb * mix(vec3(1.0), tone, min(1.0, sampledDiffuseColor.a * 2.0));
    diffuseColor.rgb = mix(bare, diffuse * dye * clamp(mix(1.0, fold, 0.85), 0.0, 2.2), worn);
  #endif`,
} as const;

/** Cor do agente em tecido de verdade: menos viva que a do desenho. */
function cloth(hex: string): Color {
  const c = new Color(hex);
  const hsl = c.getHSL({ h: 0, s: 0, l: 0 });
  return c.setHSL(hsl.h, hsl.s * 0.74, Math.min(0.76, 0.05 + hsl.l * 0.74));
}

const UP = new Vector3(0, 1, 0);
const [v0, v1, v2, v3, v4, v5] = Array.from({ length: 6 }, () => new Vector3());
const [q0, q1, q2] = Array.from({ length: 3 }, () => new Quaternion());
const m0 = new Matrix4();
const place = (o: Object3D, out: Vector3) => out.setFromMatrixPosition(o.matrixWorld);

interface Limb {
  upper: Object3D;
  lower: Object3D;
  end: Object3D;
}

/** Vira `o` no mundo por `turn`, com força `k`, e refaz a matriz dele e dos filhos. */
function swing(o: Object3D, turn: Quaternion, k = 1): void {
  o.parent!.getWorldQuaternion(q1);
  // no espaço do pai: inverso(pai) * giro * pai
  q2.copy(q1).invert().multiply(turn).multiply(q1).multiply(o.quaternion);
  if (k < 1) o.quaternion.slerp(q2, k);
  else o.quaternion.copy(q2);
  o.updateMatrixWorld(true);
}

/** Leva a ponta de um braço ou perna até `target` (mundo), com a dobra para o lado de `pole`. */
function solve({ upper, lower, end }: Limb, target: Vector3, pole: Vector3, k: number): void {
  const [s, e, w] = [place(upper, v0), place(lower, v1), place(end, v2)];
  const [a, b] = [s.distanceTo(e), e.distanceTo(w)];
  const to = v3.copy(target).sub(s);
  const d = Math.min(a + b - 1e-3, Math.max(Math.abs(a - b) + 1e-3, to.length()));
  to.normalize();
  const x = (a * a - b * b + d * d) / (2 * d);
  const side = v4.copy(pole).addScaledVector(to, -pole.dot(to)).normalize();
  const elbow = v5.copy(s).addScaledVector(to, x).addScaledVector(side, Math.sqrt(Math.max(0, a * a - x * x)));
  const goal = to.multiplyScalar(d).add(s).clone();
  swing(upper, q0.setFromUnitVectors(e.sub(s).normalize(), elbow.sub(s).normalize()), k);
  place(lower, v1);
  place(end, v2);
  swing(lower, q0.setFromUnitVectors(v2.sub(v1).normalize(), goal.sub(v1).normalize()), k);
}

/**
 * Giro da mão, visto do corpo: os dedos (+Z da mão) para a frente ou para cima, e o indicador (+Y) para cima ou, com a palma
 * para baixo, para dentro. `side`: 1 = esquerda.
 */
export function handTurn(side: 1 | -1, palm: number, up: number): Quaternion {
  const [p, u] = [palm * 1.5, up * 1.5];
  const tip = new Vector3(-side * 0.12, Math.sin(u), Math.cos(u)).normalize();
  const index = new Vector3(-side * Math.sin(p), Math.cos(p) * Math.cos(u), -Math.sin(u) * Math.cos(p));
  index.addScaledVector(tip, -index.dot(tip)).normalize();
  return new Quaternion().setFromRotationMatrix(m0.makeBasis(index.clone().cross(tip).normalize(), index, tip));
}

interface Arm extends Limb {
  /** Dos dedos e do lado do indicador para o osso da mão. */
  frame: Quaternion;
  side: 1 | -1;
  /** Alvo e força de agora: chegam aos da pose aos poucos. */
  now: Reach;
  k: number;
}

/** O arquivo da pessoa já chegou? O primeiro pedido começa a baixar. */
export const personReady = (who: Actor): boolean => !!bodyOf(who.file);

/** Se o arquivo de `who` não veio, alguém parecido que já chegou. */
export function doubleOf(who: Actor): Actor | undefined {
  const file = standIn(who.file, CAST.filter((p) => p.look === who.look).map((p) => p.file));
  return CAST.find((p) => p.file === file);
}

export class Person {
  /** Pés na origem, olhando para +Z. */
  readonly root = new Group();
  private readonly palette = new Palette();
  private readonly body: Body;
  private readonly rig: Object3D;
  private readonly mixer: AnimationMixer;
  private readonly sex: 'f' | 'm';
  private readonly bones = new Map<string, Object3D>();
  private readonly meshes: SkinnedMesh[] = [];
  private readonly arms: [Arm, Arm];
  private readonly legs: [Limb, Limb];
  /** Pé chapado no chão, visto do corpo, e a altura do tornozelo. */
  private readonly soles: Quaternion[];
  private readonly ankle: number;
  private readonly grip = new Object3D();
  private readonly crown = new Object3D();
  private action: AnimationAction | null = null;
  private clip = '';
  private readonly now = { lean: 0, twist: 0, nod: 0, turn: 0, lift: 0 };
  private seat = 0;
  private speed = 1;
  private held: HeldItem = 'none';
  private heldMesh: Group | null = null;
  private placed = false;
  private readonly height: number;

  constructor(readonly look: Appearance, who: Actor, readonly costume?: Costume) {
    const body = (this.body = bodyOf(who.file) as Body);
    body.users++;
    this.sex = who.look;
    this.rig = clone(body.scene);
    this.root.add(this.rig);
    this.root.updateMatrixWorld(true);
    const dye = cloth(look.top);
    const mean = new Color().setRGB(body.top[0] / 255, body.top[1] / 255, body.top[2] / 255, 'srgb');
    this.rig.traverse((o) => {
      if (/^Bip01/.test(o.name)) this.bones.set(o.name, o as Bone);
      if (!(o as SkinnedMesh).isSkinnedMesh) return;
      const m = o as SkinnedMesh;
      const src = m.material as MeshStandardMaterial;
      const hair = src.name === 'fios';
      const mat = new MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughness: hair ? 0.75 : 0.72, metalness: 0 });
      if (hair) Object.assign(mat, { alphaTest: 0.4, side: src.side });
      if (mat.map) mat.map.anisotropy = 8;
      m.material = this.palette.add(mat, hair ? undefined : { ...DYE, uniforms: { dye: { value: dye }, tone: { value: toneOf(who, look.skin) }, dyeMean: { value: Math.max(0.02, 0.2126 * mean.r + 0.7152 * mean.g + 0.0722 * mean.b) } } });
      m.castShadow = m.receiveShadow = true;
      if (!hair) levels(m, 0.04);
      // folga para o braço erguido: evita refazer a esfera a cada pose
      m.boundingSphere = new Sphere(new Vector3(0, 0.95, 0), 1.4);
      this.meshes.push(m);
    });
    const bone = (name: string) => this.bones.get(`Bip01_${name}`)!;
    const arm = (s: 'L' | 'R', side: 1 | -1): Arm => {
      const end = bone(`${s}_Hand`);
      const tip = bone(`${s}_Finger2`).position.clone().normalize();
      const index = bone(`${s}_Finger1`).position.clone().sub(bone(`${s}_Finger4`).position);
      index.addScaledVector(tip, -index.dot(tip)).normalize();
      const frame = new Quaternion().setFromRotationMatrix(m0.makeBasis(v0.copy(index).cross(tip).normalize(), index, tip)).invert();
      return { upper: bone(`${s}_UpperArm`), lower: bone(`${s}_Forearm`), end, frame, side, now: at(0.2, 0, 0.1), k: 0 };
    };
    this.arms = [arm('L', 1), arm('R', -1)];
    this.legs = [
      { upper: bone('L_Thigh'), lower: bone('L_Calf'), end: bone('L_Foot') },
      { upper: bone('R_Thigh'), lower: bone('R_Calf'), end: bone('R_Foot') },
    ];
    this.soles = this.legs.map((l) => l.end.getWorldQuaternion(new Quaternion()));
    this.ankle = place(this.legs[0].end, v0).y;
    // a mão direita segura: Z ao longo dos dedos e Y para o lado do polegar
    const right = this.arms[1];
    this.grip.quaternion.copy(right.frame).invert();
    this.grip.position.set(0, 0, 0.085).applyQuaternion(this.grip.quaternion);
    right.end.add(this.grip);
    const [x0, , z0, x1, y1, z1] = body.skull;
    this.height = y1;
    const head = bone('Head');
    if (costume) {
      head.add(this.crown);
      this.crown.quaternion.copy(head.getWorldQuaternion(q0)).invert();
      // o chapéu foi desenhado para uma cabeça redonda de raio HEAD
      const k = Math.min(0.72, ((x1 - x0) / 2 + 0.012) / HEAD);
      this.crown.scale.setScalar(k);
      this.crown.position.copy(head.worldToLocal(v0.set((x0 + x1) / 2, y1 - HEAD * k * 0.92, Math.max(z0, -0.13) * 0.5 + z1 * 0.5)));
      const s = new Shape();
      if (costume === 'vampire') {
        const back = bone('Spine2');
        const cape = new Object3D();
        cape.quaternion.copy(back.getWorldQuaternion(q0)).invert();
        cape.position.copy(back.worldToLocal(v0.set(0, y1 - 0.83, -0.02)));
        cape.scale.setScalar(1.02);
        back.add(cape);
        drawCape(s);
        cape.add(s.build(this.palette));
      } else {
        drawHat(s, costume, HEAD);
        this.crown.add(s.build(this.palette));
      }
    }
    this.mixer = new AnimationMixer(this.rig);
  }

  /** Luz do lugar onde a pessoa está: o tom, a sombra dos móveis em volta e as luminárias de `from`. */
  light(c: Color, from?: Palette): void {
    this.palette.tint(c);
    if (from) this.palette.follow(from);
  }

  /** De longe, a sombra vira só a mancha no chão. */
  set shadow(on: boolean) {
    for (const m of this.meshes) m.castShadow = on;
  }

  /** Altura do topo da cabeça agora, para o balão. */
  get top(): number {
    return this.height - (this.seat > 0.02 ? 0.92 - this.seat - 0.1 : 0);
  }

  private play(name: Tune['clip'], rate: number): void {
    const { clips } = kitOf();
    const clip = clips.has(`${this.sex}_${name}`) ? `${this.sex}_${name}` : `m_${name}`;
    if (clip !== this.clip) {
      const next = this.mixer.clipAction(clips.get(clip)!);
      next.reset().play();
      // cada um começa num ponto do movimento: ninguém se mexe em coro
      next.time = Math.random() * next.getClip().duration;
      if (this.action) this.action.crossFadeTo(next, 0.35, false);
      else next.setEffectiveWeight(1);
      this.action = next;
      this.clip = clip;
    }
    this.action!.timeScale = rate;
  }

  update(to: { x: number; z: number; seat: number; yaw: number }, pose: Pose, held: HeldItem, t: number, dt: number): void {
    const { root, now, bones } = this;
    const k = this.placed ? 1 - Math.exp(-dt * 16) : 1;
    const soft = this.placed ? 1 - Math.exp(-dt * 9) : 1;
    const p = root.position;
    const jump = !this.placed || Math.hypot(to.x - p.x, to.z - p.z) > 2;
    const [x, z] = [p.x, p.z];
    p.x += (to.x - p.x) * (jump ? 1 : k);
    p.z += (to.z - p.z) * (jump ? 1 : k);
    let turn = to.yaw - root.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    root.rotation.y += turn * (jump ? 1 : 1 - Math.exp(-dt * 10));
    this.seat += (to.seat - this.seat) * k;
    const goal = tune(pose, to.seat > 0, held, t);
    // o passo acompanha a velocidade de verdade
    const walked = jump || !dt ? 1 : Math.hypot(p.x - x, p.z - z) / dt;
    this.speed += (walked - this.speed) * Math.min(1, dt * 6);
    const pace = kitOf().pace.get(`${this.sex}_walk`) ?? 1.1;
    this.play(goal.clip, goal.clip === 'walk' ? Math.min(2.6, Math.max(0.6, this.speed / pace)) : 1);
    this.mixer.update(dt);
    for (const key of Object.keys(now) as (keyof typeof now)[]) now[key] += (goal[key] - now[key]) * soft;
    this.placed = true;

    const hip = bones.get('Bip01')!;
    root.updateMatrixWorld(true);
    const s = Math.min(1, this.seat / Math.max(0.05, to.seat || 0.5));
    if (s > 0.02) {
      // sentado: o quadril vai para o assento, e os pés ficam onde estavam
      const feet = this.legs.map((l) => place(l.end, new Vector3()));
      const flat = this.legs.map((l, i) => l.end.getWorldQuaternion(new Quaternion()).slerp(q1.copy(root.quaternion).multiply(this.soles[i]), 0.85));
      // o movimento foi gravado com os pés recolhidos: aqui eles pousam à frente da cadeira
      feet.forEach((f, i) => {
        v0.copy(f).sub(p).applyQuaternion(q2.copy(root.quaternion).invert());
        v0.set((i ? -1 : 1) * Math.max(0.09, Math.abs(v0.x) * 0.8), this.ankle, Math.max(0.3 + i * 0.05, v0.z));
        f.copy(v0).applyQuaternion(root.quaternion).add(p);
      });
      hip.position.y += (this.seat + 0.1 - hip.position.y) * s;
      hip.updateMatrixWorld(true);
      const ahead = new Vector3(0, 0.6, 1).applyQuaternion(root.quaternion);
      this.legs.forEach((l, i) => {
        solve(l, feet[i], ahead, s);
        l.end.parent!.getWorldQuaternion(q1);
        l.end.quaternion.slerp(q2.copy(q1).invert().multiply(flat[i]), s);
        l.end.updateMatrixWorld(true);
      });
    }
    p.y = now.lift;
    const right = new Vector3(1, 0, 0).applyQuaternion(root.quaternion);
    const bend = (name: string, axis: Vector3, a: number) => Math.abs(a) > 1e-3 && swing(bones.get(`Bip01_${name}`)!, q0.setFromAxisAngle(axis, a));
    bend('Spine', right, now.lean * 0.4);
    bend('Spine1', right, now.lean * 0.3);
    bend('Spine2', right, now.lean * 0.3);
    bend('Spine2', UP, now.twist);
    bend('Neck', right, now.nod * 0.4);
    bend('Head', right, now.nod * 0.6);
    bend('Head', UP, now.turn);

    const base = place(hip, new Vector3());
    this.arms.forEach((a, i) => {
      const r = i ? goal.right : goal.left;
      const on = r ? 1 : 0;
      if (r) {
        // de repouso para a pose: o alvo já nasce no lugar, e só a força cresce
        const f = a.k < 0.05 ? 1 : soft;
        const y = r.floor ? r.y - base.y : r.y;
        for (const [key, v] of [['x', r.x], ['y', y], ['z', r.z], ['palm', r.palm], ['up', r.up]] as const) a.now[key] += (v - a.now[key]) * f;
      }
      a.k += (on - a.k) * soft;
      if (a.k < 0.02) return;
      const n = a.now;
      const target = new Vector3(n.x * a.side, n.y, n.z).applyQuaternion(root.quaternion).add(base);
      const pole = new Vector3(a.side * 0.55, -1, -0.35).applyQuaternion(root.quaternion);
      solve(a, target, pole, a.k);
      const want = handTurn(a.side, n.palm, n.up).premultiply(root.quaternion).multiply(a.frame);
      a.end.parent!.getWorldQuaternion(q1);
      a.end.quaternion.slerp(q2.copy(q1).invert().multiply(want), a.k);
      a.end.updateMatrixWorld(true);
    });
    this.carry(held);
  }

  private carry(held: HeldItem): void {
    if (held === this.held) return;
    this.held = held;
    if (this.heldMesh) {
      release(this.heldMesh);
      this.heldMesh.removeFromParent();
    }
    this.heldMesh = heldModel(held, this.look.skin)?.build(this.palette, false) ?? null;
    if (this.heldMesh) this.grip.add(this.heldMesh);
  }

  dispose(): void {
    // a malha e as texturas da pessoa são de todos que têm o mesmo corpo (leaveBody); os adereços são só dela
    this.root.traverse((o) => {
      if (o instanceof Mesh && !(o as SkinnedMesh).isSkinnedMesh) o.geometry.dispose();
    });
    for (const m of this.meshes) m.skeleton.dispose();
    this.mixer.stopAllAction();
    this.palette.dispose();
    this.root.removeFromParent();
    leaveBody(this.body);
  }
}
