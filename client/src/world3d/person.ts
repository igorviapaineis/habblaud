// Personagem em 3D: os ossos e as poses. As peças do corpo, nas cores e no estilo da aparência que o agente já tem, estão em
// figure.ts. As poses são ângulos de articulação; a troca de uma para outra é amaciada, então ninguém "pula" de quadro.
import { Bone, BufferAttribute, type BufferGeometry, type Color, Group, Skeleton, SkinnedMesh, Sphere, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Appearance, HeldItem, Pose } from '../art/api';
import { BONE, BONES, drawAccessory, drawArm, drawHead, drawHips, drawLeg, drawTorso, HEAD } from './figure';
import { type Costume, drawCape, drawHat } from './season';
import { levels, Palette, release, Shape } from './shape';

const HIP = 0.8;
const THIGH = 0.37;
const UPPER = 0.27;
const FORE = 0.25;
/** Centro da cabeça, a partir do quadril. */
const NECK = 0.745;

/** Ângulos (rad). Braço e coxa: positivo = para a frente. `Out` = abre para o lado. */
interface Joints {
  lean: number;
  twist: number;
  nod: number;
  turn: number;
  armL: number;
  armLOut: number;
  elbowL: number;
  armR: number;
  armROut: number;
  elbowR: number;
  legL: number;
  kneeL: number;
  legR: number;
  kneeR: number;
  lift: number;
  /** Giro do antebraço: 0 com as palmas para dentro, 1 com elas para baixo. */
  palm: number;
}

const REST: Joints = { lean: 0, twist: 0, nod: 0, turn: 0, armL: 0, armLOut: 0.1, elbowL: 0.15, armR: 0, armROut: 0.1, elbowR: 0.15, legL: 0, kneeL: 0, legR: 0, kneeR: 0, lift: 0, palm: 0 };

/** Articulações da pose no instante `t` (s). Pura. */
export function joints(pose: Pose, seated: boolean, held: HeldItem, t: number, speed = 1): Joints {
  const j: Joints = { ...REST, lift: Math.sin(t * 1.9) * 0.004, nod: Math.sin(t * 0.7) * 0.03, turn: Math.sin(t * 0.43) * 0.12 };
  const both = (arm: number, elbow: number, out = 0.1) => Object.assign(j, { armL: arm, armR: arm, elbowL: elbow, elbowR: elbow, armLOut: out, armROut: out });
  if (seated) Object.assign(j, { legL: 1.5, legR: 1.5, kneeL: 1.5, kneeR: 1.5 }, { armL: 0.45, armR: 0.45, elbowL: 0.9, elbowR: 0.9 });
  switch (pose) {
    case 'walk':
    case 'run': {
      const fast = pose === 'run';
      const ph = t * (fast ? 13 : 8.4) * speed;
      const a = Math.sin(ph) * (fast ? 0.85 : 0.52);
      Object.assign(j, { legL: a, legR: -a, armL: -a * 0.85, armR: a * 0.85, lean: fast ? 0.2 : 0.04, lift: Math.abs(Math.cos(ph)) * 0.035, turn: 0, twist: Math.sin(ph) * 0.07 });
      j.kneeL = Math.max(0, -Math.cos(ph)) * (fast ? 1.3 : 0.8) + 0.06;
      j.kneeR = Math.max(0, Math.cos(ph)) * (fast ? 1.3 : 0.8) + 0.06;
      j.elbowL = j.elbowR = fast ? 1.3 : 0.35;
      if (held !== 'none') Object.assign(j, { armR: 0.5, elbowR: 1.1 });
      if (held === 'box') Object.assign(j, { armL: 0.5, elbowL: 1.1 });
      break;
    }
    case 'type': {
      both(0.75, 1.06, 0.02);
      j.palm = 0.9;
      j.elbowL += Math.sin(t * 17) * 0.045;
      j.elbowR += Math.sin(t * 15 + 2) * 0.045;
      Object.assign(j, { lean: 0.07, nod: 0.1 + Math.sin(t * 0.8) * 0.03, turn: Math.sin(t * 0.37) * 0.1 });
      break;
    }
    case 'raise_hand':
      Object.assign(j, { armR: 2.95, armROut: 0.12 + Math.sin(t * 5.5) * 0.14, elbowR: 0.12 + Math.sin(t * 5.5) * 0.1, twist: -0.05, nod: -0.12, turn: 0, lift: j.lift + 0.012 });
      break;
    case 'sleep':
      both(0.35, 1.2, -0.02);
      Object.assign(j, { lean: 0.2, nod: 0.55 + Math.sin(t * 1.1) * 0.04, turn: 0.15 });
      break;
    case 'read':
      both(0.7, 1.25, -0.08);
      Object.assign(j, { nod: 0.32, turn: Math.sin(t * 0.9) * 0.06 });
      break;
    case 'drink':
      Object.assign(j, { armR: 0.8 + Math.sin(t * 1.3) * 0.25, elbowR: 1.9 });
      break;
    case 'groom':
      Object.assign(j, { armR: 1.45 + Math.sin(t * 5) * 0.08, elbowR: 1.75 + Math.sin(t * 5) * 0.12, nod: -0.06, turn: Math.sin(t * 0.8) * 0.2 });
      break;
    case 'use':
      Object.assign(j, { armR: 1.25, elbowR: 0.35 + Math.sin(t * 6) * 0.12 });
      break;
    case 'talk':
      Object.assign(j, { armR: 0.55 + Math.sin(t * 3.1) * 0.25, elbowR: 1.15 + Math.sin(t * 4.3) * 0.25, armL: 0.3 + Math.sin(t * 2.3) * 0.12, elbowL: 0.9 });
      break;
    case 'stretch':
    case 'cheer':
      both(2.85, 0.25 + Math.sin(t * (pose === 'cheer' ? 9 : 1.6)) * 0.15, 0.22);
      Object.assign(j, { lean: -0.08, nod: -0.2, lift: pose === 'cheer' ? Math.abs(Math.sin(t * 7)) * 0.07 : 0.01 });
      break;
    case 'wait':
      both(0.62, 1.75, -0.22);
      Object.assign(j, { lean: -0.06 });
      break;
    case 'sulk':
      Object.assign(j, { nod: 0.45, lean: 0.12 });
      break;
    case 'game':
      both(0.62, 1.05, -0.14);
      j.elbowL += Math.sin(t * 11) * 0.05;
      j.elbowR += Math.sin(t * 13 + 1) * 0.05;
      Object.assign(j, { lean: 0.2, nod: 0.02, turn: Math.sin(t * 1.7) * 0.08, twist: Math.sin(t * 1.3) * 0.08 });
      break;
    case 'play': {
      // o braço da raquete vai e volta no tempo da bola (1,1 s por troca)
      const swing = Math.sin(t * 5.7);
      Object.assign(j, { armR: 0.75 + swing * 0.5, armROut: 0.45 - swing * 0.4, elbowR: 0.8, armL: 0.35, armLOut: 0.35, elbowL: 0.9, lean: 0.18, twist: swing * 0.25 });
      Object.assign(j, { legL: 0.28, legR: 0.12, kneeL: 0.42, kneeR: 0.3, lift: Math.abs(swing) * 0.02 });
      break;
    }
    case 'rps':
      if (held === 'none') Object.assign(j, { armR: 0.75 + Math.abs(Math.sin(t * 5)) * 0.5, elbowR: 1.25, armL: 0.3, elbowL: 1.2 });
      else Object.assign(j, { armR: 1.3, elbowR: 0.25, armL: 0.2, elbowL: 0.6, lean: 0.08 });
      break;
    case 'laugh':
      Object.assign(j, { armR: 0.45, armROut: -0.3, elbowR: 1.75, armL: 0.3, elbowL: 0.6, lean: -0.06 + Math.sin(t * 16) * 0.035, nod: -0.24 + Math.sin(t * 16) * 0.05, turn: 0, lift: Math.abs(Math.sin(t * 8)) * 0.012 });
      break;
  }
  return j;
}

function heldModel(item: HeldItem, skin: string): Shape | null {
  const s = new Shape();
  switch (item) {
    case 'coffee':
    case 'water':
      s.cyl(0.04, 0.032, 0.1, item === 'coffee' ? '#ffffff' : '#9fd0f0', 0, -0.05, 0.03, 'gloss');
      break;
    case 'papers':
    case 'book':
      s.slab(0.24, 0.012, 0.18, item === 'book' ? '#b5483d' : '#ffffff', 0.13, 0, 0.05, 'matte', { rx: 0.4 });
      if (item === 'book') s.slab(0.225, 0.014, 0.165, '#fbf5e6', 0.13, 0.008, 0.05, 'matte', { rx: 0.4 });
      break;
    case 'laptop':
      s.box(0.34, 0.016, 0.23, '#aeb4bd', 0.13, -0.03, 0.09, 'metal').box(0.34, 0.22, 0.012, '#aeb4bd', 0.13, -0.02, 0.21, 'metal', { rx: 0.25 }).slab(0.31, 0.19, 0.004, '#7fb4e6', 0.13, -0.005, 0.2, 'gloss', { rx: 0.25 });
      break;
    case 'phone':
      s.box(0.06, 0.11, 0.01, '#22252c', 0, 0, 0.03, 'gloss');
      break;
    case 'box':
      s.box(0.34, 0.24, 0.28, '#c99a6c', 0.19, -0.08, 0.14, 'fabric').slab(0.342, 0.03, 0.06, '#e8d3b0', 0.19, 0.045, 0.281);
      break;
    case 'paddle':
      s.cyl(0.014, 0.014, 0.1, '#c48d5a', 0, 0, 0.05, 'wood', { rx: Math.PI / 2 }, 8).cyl(0.085, 0.085, 0.02, '#d3423a', 0, 0.04, 0.17, 'matte', { rz: Math.PI / 2 }, 18);
      break;
    case 'popcorn':
      s.cyl(0.07, 0.052, 0.13, '#e05a5a', 0.03, -0.06, 0.05, 'gloss', undefined, 12);
      for (let i = 0; i < 9; i++) s.ball(0.026, i % 3 ? '#fff3c9' : '#ffe08a', 0.03 + Math.cos(i * 2.4) * 0.045, 0.08 + (i % 2) * 0.016, 0.05 + Math.sin(i * 2.4) * 0.045, 'matte', undefined, 6);
      break;
    case 'controller':
      s.box(0.15, 0.03, 0.08, '#2f3440', 0.16, 0, 0.05, 'gloss').ball(0.03, '#2f3440', 0.09, 0, 0.02, 'gloss', undefined, 8).ball(0.03, '#2f3440', 0.23, 0, 0.02, 'gloss', undefined, 8).ball(0.012, '#e05a5a', 0.2, 0.033, 0.06, 'gloss', undefined, 6).ball(0.012, '#5fd07a', 0.12, 0.033, 0.06, 'gloss', undefined, 6);
      break;
    // a mão da rodada aparece maior que a do corpo, para dar para ler de cima
    case 'rock':
      s.ball(0.075, skin, 0, 0, 0.05, 'matte', { sy: 0.85 }, 10);
      break;
    case 'paper':
      s.box(0.12, 0.025, 0.16, skin, 0, 0, 0.09);
      break;
    case 'scissors':
      s.ball(0.055, skin, 0, 0, 0.03, 'matte', undefined, 10).cyl(0.014, 0.014, 0.14, skin, 0.03, -0.07, 0.12, 'matte', { rx: Math.PI / 2, rz: -0.35 }, 7).cyl(0.014, 0.014, 0.14, skin, -0.03, -0.07, 0.12, 'matte', { rx: Math.PI / 2, rz: 0.35 }, 7);
      break;
    case 'lipstick':
      s.cyl(0.013, 0.013, 0.05, '#2f3440', 0, 0, 0.03, 'gloss', undefined, 8).cyl(0.004, 0.011, 0.025, '#d3304f', 0, 0.05, 0.03, 'gloss', undefined, 8);
      break;
    case 'comb':
      s.slab(0.02, 0.15, 0.035, '#3f7fd8', 0, -0.02, 0.03, 'gloss');
      break;
    default:
      return null;
  }
  return s;
}

/** O corpo é uma malha só, com um osso por articulação e um de meio ângulo em cada dobra: uma chamada de desenho por pessoa. */
export class Person {
  /** Pés na origem, olhando para +Z. */
  readonly root = new Group();
  private readonly palette = new Palette();
  private readonly mesh: SkinnedMesh;
  private readonly bones = Array.from({ length: BONES }, () => new Bone());
  private readonly body = this.bones[BONE.body];
  private readonly torso = this.bones[BONE.torso];
  private readonly head = this.bones[BONE.head];
  private now: Joints = { ...REST };
  private seat = 0;
  private held: HeldItem = 'none';
  private heldMesh: Group | null = null;
  private placed = false;

  constructor(readonly look: Appearance, readonly costume?: Costume) {
    // com chapéu de fantasia, o cabelo alto e o boné dão lugar a ele
    const a: Appearance = costume && costume !== 'vampire' ? { ...look, accessory: ['cap', 'beanie', 'headphones', 'bow'].includes(look.accessory) ? 'none' : look.accessory, hairStyle: ['afro', 'spiky', 'mohawk', 'curly'].includes(look.hairStyle) ? 'short' : look.hairStyle } : look;
    const { bones, body, torso, head } = this;
    [1, -1].forEach((side, i) => {
      const put = (bone: number, into: Bone, x: number, y: number) => {
        bones[bone + i].position.set(x, y, 0);
        into.add(bones[bone + i]);
      };
      put(BONE.arm, torso, side * 0.192, 0.425);
      put(BONE.shoulder, torso, side * 0.192, 0.425);
      put(BONE.fore, bones[BONE.arm + i], 0, -UPPER);
      put(BONE.elbow, bones[BONE.arm + i], 0, -UPPER);
      put(BONE.leg, body, side * 0.078, -0.02);
      put(BONE.hip, body, side * 0.078, -0.02);
      put(BONE.shin, bones[BONE.leg + i], 0, -THIGH);
      put(BONE.knee, bones[BONE.leg + i], 0, -THIGH);
    });
    head.position.y = NECK;
    torso.add(head);
    body.add(torso);
    body.updateMatrixWorld(true);
    const pieces: BufferGeometry[] = [];
    const at = new Vector3();
    /** Peças presas a um osso só, desenhadas a partir dele; as que dobram já dizem os seus. */
    const build = (bone: number | null, draw: (s: Shape) => void) => {
      const s = new Shape();
      draw(s);
      for (const g of s.geometries().values()) {
        if (bone !== null) {
          const n = g.getAttribute('position').count;
          g.setAttribute('skinIndex', new BufferAttribute(new Uint8Array(n * 4).fill(bone), 4));
          const weight = new Uint8Array(n * 4);
          for (let i = 0; i < n; i++) weight[i * 4] = 255;
          g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true));
          at.setFromMatrixPosition(bones[bone].matrixWorld);
          g.translate(at.x, at.y, at.z);
        }
        pieces.push(g);
      }
    };
    build(BONE.torso, (s) => {
      drawTorso(s, a);
      if (costume === 'vampire') drawCape(s);
    });
    build(BONE.head, (s) => {
      drawHead(s, a, a.accessory === 'cap' || a.accessory === 'beanie' || (!!costume && costume !== 'vampire'));
      drawAccessory(s, a);
      if (costume) drawHat(s, costume, HEAD);
    });
    build(null, (s) => {
      drawHips(s, a);
      for (const i of [0, 1]) {
        drawArm(s, a, i);
        drawLeg(s, a, i);
      }
    });
    this.mesh = levels(new SkinnedMesh(mergeGeometries(pieces)!, this.palette.get('matte')), 0.07);
    for (const g of pieces) g.dispose();
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.add(body);
    this.mesh.bind(new Skeleton(bones));
    // folga para o braço erguido e para quem deita na mesa: evita refazer a esfera a cada pose
    this.mesh.boundingSphere = new Sphere(new Vector3(0, 0.95, 0), 1.35);
    this.root.add(this.mesh);
  }

  /** Luz do lugar onde a pessoa está: o tom, a sombra dos móveis em volta e as luminárias de `from`. */
  light(c: Color, from?: Palette): void {
    this.palette.tint(c);
    if (from) this.palette.follow(from);
  }

  /** De longe, a sombra vira só a mancha no chão. */
  set shadow(on: boolean) {
    this.mesh.castShadow = on;
  }

  /** Altura do topo da cabeça agora, para o balão. */
  get top(): number {
    return this.body.position.y + NECK + HEAD * 1.25;
  }

  update(at: { x: number; z: number; seat: number; yaw: number }, pose: Pose, held: HeldItem, t: number, dt: number): void {
    const seated = at.seat > 0;
    const k = this.placed ? 1 - Math.exp(-dt * 16) : 1;
    const p = this.root.position;
    const jump = !this.placed || Math.hypot(at.x - p.x, at.z - p.z) > 2;
    p.x += (at.x - p.x) * (jump ? 1 : k);
    p.z += (at.z - p.z) * (jump ? 1 : k);
    let turn = at.yaw - this.root.rotation.y;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    this.root.rotation.y += turn * (jump ? 1 : 1 - Math.exp(-dt * 10));
    this.seat += (at.seat - this.seat) * k;
    const goal = joints(pose, seated, held, t);
    const j = this.now;
    for (const key of Object.keys(goal) as (keyof Joints)[]) j[key] += (goal[key] - j[key]) * k;
    this.placed = true;
    // em pé, o quadril desce um pouco no passo aberto; sentado, fica na altura do assento
    const stand = HIP - 0.1 * (1 - Math.cos(Math.max(Math.abs(j.legL), Math.abs(j.legR))));
    const s = at.seat > 0 || this.seat > 0.02 ? Math.min(1, this.seat / Math.max(0.05, at.seat || 0.5)) : 0;
    this.body.position.y = stand * (1 - s) + (this.seat + 0.075) * s + j.lift;
    this.torso.rotation.set(j.lean, j.twist, 0);
    this.head.rotation.set(j.nod, j.turn, 0);
    /** Vira um osso e, na metade do ângulo, o que alisa a dobra dele. */
    const bend = (bone: number, half: number, x: number, z = 0, y = 0) => {
      this.bones[bone].rotation.set(x, y, z);
      this.bones[half].rotation.set(x / 2, y / 2, z / 2);
    };
    const palm = j.palm * (Math.PI / 2);
    bend(BONE.arm, BONE.shoulder, -j.armL, j.armLOut);
    bend(BONE.arm + 1, BONE.shoulder + 1, -j.armR, -j.armROut);
    bend(BONE.fore, BONE.elbow, -j.elbowL, 0, -palm);
    bend(BONE.fore + 1, BONE.elbow + 1, -j.elbowR, 0, palm);
    bend(BONE.leg, BONE.hip, -j.legL);
    bend(BONE.leg + 1, BONE.hip + 1, -j.legR);
    bend(BONE.shin, BONE.knee, j.kneeL);
    bend(BONE.shin + 1, BONE.knee + 1, j.kneeR);
    if (held !== this.held) {
      this.held = held;
      if (this.heldMesh) {
        release(this.heldMesh);
        this.heldMesh.removeFromParent();
      }
      this.heldMesh = heldModel(held, this.look.skin)?.build(this.palette, false) ?? null;
      if (this.heldMesh) {
        this.heldMesh.position.y = -FORE - 0.02;
        this.heldMesh.rotation.x = Math.PI / 2;
        this.bones[BONE.fore + 1].add(this.heldMesh);
      }
    }
  }

  dispose(): void {
    release(this.root);
    this.mesh.skeleton.dispose();
    this.palette.dispose();
    this.root.removeFromParent();
  }
}
