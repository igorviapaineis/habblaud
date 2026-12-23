// Personagem em 3D: corpo articulado montado com formas simples, nas cores e no estilo da aparência que o agente já tem.
// As poses são ângulos de articulação; a troca de uma para outra é amaciada, então ninguém "pula" de quadro.
import { Bone, BufferAttribute, type BufferGeometry, CapsuleGeometry, type Color, Group, LatheGeometry, Skeleton, SkinnedMesh, Sphere, SphereGeometry, TorusGeometry, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Appearance, HeldItem, Pose } from '../art/api';
import { mix } from '../art/core/color';
import { type Costume, drawCape, drawHat } from './season';
import { levels, Palette, release, Shape } from './shape';

const HIP = 0.8;
const THIGH = 0.37;
const SHIN = 0.36;
const TORSO = 0.5;
const UPPER = 0.27;
const FORE = 0.25;
const HEAD = 0.175;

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
}

const REST: Joints = { lean: 0, twist: 0, nod: 0, turn: 0, armL: 0, armLOut: 0.1, elbowL: 0.15, armR: 0, armROut: 0.1, elbowR: 0.15, legL: 0, kneeL: 0, legR: 0, kneeR: 0, lift: 0 };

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
      both(0.62, 0.98, 0.02);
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

function hair(s: Shape, a: Appearance): void {
  const c = a.hair;
  const dark = mix(c, '#1a1210', 0.18);
  const R = HEAD;
  /** Casca do cabelo: do topo até `to` (fração da esfera), inclinada para a nuca, com a testa livre. */
  const cap = (to: number, grow: number, tilt = -0.42) => s.add(new SphereGeometry(R * grow, 18, 10, 0, Math.PI * 2, 0, Math.PI * to), c, 'matte', 0, 0.012, -0.008, { rx: tilt, sy: 1.08 });
  const hat = a.accessory === 'cap' || a.accessory === 'beanie';
  /** Franja penteada para um lado (some debaixo de boné e gorro). */
  const fringe = (side: number, n = 6) => {
    if (hat) return;
    for (let i = 0; i < n; i++) {
      const u = i / (n - 1);
      s.ball(0.062, c, side * (0.105 - u * 0.2), 0.125 + Math.sin(u * Math.PI) * 0.022, 0.098 + Math.sin(u * Math.PI) * 0.032, 'matte', { sx: 1, sy: 0.62, sz: 0.72, rz: side * 0.4 }, 12);
    }
  };
  const curls = (n: number, r: number, size: number, low: number) => {
    for (let i = 0; i < n; i++) {
      const y = 1 - (i / n) * (1 - low);
      const k = Math.sqrt(Math.max(0, 1 - y * y));
      const p = i * 2.399963;
      const z = Math.sin(p) * k;
      if (z > 0.35 && y < 0.42) continue;
      s.ball(size, i % 3 ? c : dark, Math.cos(p) * k * r, 0.015 + y * r * 1.05, z * r - 0.012, 'matte', undefined, 6);
    }
  };
  // debaixo do chapéu, os penteados altos ficam só com a casca
  if (hat && ['afro', 'curly', 'spiky', 'mohawk'].includes(a.hairStyle)) return void cap(0.52, 1.06);
  switch (a.hairStyle) {
    case 'bald':
      return;
    case 'buzz':
      cap(0.46, 1.035);
      return;
    case 'mohawk':
      cap(0.44, 1.02);
      for (let i = 0; i < 8; i++) {
        const p = -0.75 + i * 0.36;
        s.add(new SphereGeometry(0.055, 8, 8), i % 2 ? c : dark, 'matte', 0, Math.cos(p) * R * 1.2, -Math.sin(p) * R * 1.12, { rx: -p, sx: 0.45, sy: 1.55 });
      }
      return;
    case 'afro':
      curls(90, R * 1.42, 0.085, -0.5);
      return;
    case 'curly':
      cap(0.52, 1.06);
      curls(85, R * 1.13, 0.05, -0.35);
      return;
    case 'spiky':
      cap(0.5, 1.06);
      for (let i = 0; i < 26; i++) {
        const y = 1 - (i / 26) * 0.72;
        const k = Math.sqrt(1 - y * y);
        const p = i * 2.399963;
        const x = Math.cos(p) * k;
        const z = Math.sin(p) * k - 0.12;
        s.cyl(0.004, 0.042, 0.11, i % 3 ? c : dark, x * R * 1.06, y * R * 1.06 - 0.03, z * R * 1.02, 'matte', { rx: z * 1.1, rz: -x * 1.1 }, 7);
      }
      return;
    case 'short':
    case 'side_part':
      cap(0.53, 1.085);
      fringe(a.hairStyle === 'short' ? 1 : -1);
      return;
    case 'bob':
      cap(0.55, 1.1);
      fringe(1);
      for (const x of [-1, 1]) s.add(new CapsuleGeometry(0.062, 0.15, 5, 12), c, 'matte', x * 0.145, -0.05, -0.02, { sz: 1.5, rz: x * 0.06 });
      s.add(new SphereGeometry(R * 1.06, 20, 12), c, 'matte', 0, -0.045, -0.055, { sy: 0.92, sz: 0.78 });
      return;
    default:
      break;
  }
  // compridos e presos: a mesma casca, com o que cai ou fica preso atrás
  cap(0.55, 1.09);
  fringe(-1);
  if (a.hairStyle === 'bun') s.ball(0.082, dark, 0, 0.2, -0.09).add(new TorusGeometry(0.06, 0.012, 6, 16), a.topAccent, 'fabric', 0, 0.15, -0.075, { rx: 1.2 });
  else if (a.hairStyle === 'ponytail') s.ball(0.045, a.topAccent, 0, 0.07, -0.19).add(new CapsuleGeometry(0.052, 0.24, 5, 12), c, 'matte', 0, -0.075, -0.245, { rx: 0.2, sz: 0.85 });
  else if (a.hairStyle === 'pigtails') for (const x of [-1, 1]) s.ball(0.035, a.topAccent, x * 0.18, 0.02, -0.05).add(new CapsuleGeometry(0.045, 0.16, 5, 10), c, 'matte', x * 0.215, -0.1, -0.05, { rz: x * 0.22 });
  else {
    // long e wavy
    s.add(new CapsuleGeometry(0.135, 0.22, 6, 18), c, 'matte', 0, -0.12, -0.085, { sz: 0.6 });
    for (const x of [-1, 1]) s.add(new CapsuleGeometry(0.045, 0.26, 5, 10), dark, 'matte', x * 0.145, -0.11, -0.005, { rz: x * -0.03 });
    if (a.hairStyle === 'wavy') for (let i = 0; i < 9; i++) s.ball(0.052, i % 2 ? c : dark, -0.13 + (i % 5) * 0.065, -0.27 + (i % 2) * 0.05, -0.1, 'matte', undefined, 9);
  }
}

function head(s: Shape, a: Appearance): void {
  const skin = a.skin;
  const lip = mix(skin, '#b0413e', a.look === 'f' ? 0.55 : 0.32);
  s.ball(HEAD, skin, 0, 0, 0, 'matte', { sx: 0.92, sy: 1.08, sz: 0.97 }, 18);
  s.ball(0.095, skin, 0, -0.105, 0.055, 'matte', { sy: 0.75 }, 10);
  for (const x of [-1, 1]) {
    s.ball(0.037, skin, x * 0.162, -0.012, -0.005, 'matte', { sx: 0.5, sy: 1.15 }, 10);
    s.ball(0.031, '#ffffff', x * 0.062, 0.008, 0.147, 'gloss', { sz: 0.5, sy: 1.05 }, 9);
    s.ball(0.0185, a.eyes, x * 0.06, 0.008, 0.159, 'gloss', { sz: 0.45 }, 8);
    s.ball(0.006, '#ffffff', x * 0.06 + 0.007, 0.017, 0.167, 'gloss', undefined, 6);
    s.box(0.058, 0.012, 0.014, mix(a.hair, '#20140f', 0.25), x * 0.063, 0.052, 0.157, 'matte', { rz: x * -0.12, ry: x * 0.3 });
    if (a.look === 'f') s.box(0.062, 0.007, 0.01, '#231a1c', x * 0.063, 0.031, 0.162, 'matte', { rz: x * -0.1, ry: x * 0.3 });
    s.ball(0.028, mix(skin, '#e0685a', 0.28), x * 0.097, -0.05, 0.122, 'matte', { sz: 0.25, ry: x * 0.65 }, 10);
  }
  s.ball(0.021, mix(skin, '#c0705a', 0.14), 0, -0.028, 0.172, 'matte', { sy: 1.1 }, 12);
  s.add(new TorusGeometry(0.031, 0.0075, 6, 14, Math.PI), lip, 'matte', 0, -0.072, 0.157, { rz: Math.PI, rx: 0.18, sy: 0.55 });
  const beard = a.facialHair;
  if (beard === 'beard') s.add(new SphereGeometry(HEAD * 1.01, 22, 12, 0, Math.PI * 2, Math.PI * 0.62, Math.PI * 0.38), a.hair, 'matte', 0, -0.012, 0.012, { sx: 0.93, sy: 1.12 });
  else if (beard === 'stubble') s.add(new SphereGeometry(HEAD * 1.004, 22, 12, 0, Math.PI * 2, Math.PI * 0.64, Math.PI * 0.36), mix(skin, a.hair, 0.4), 'matte', 0, -0.01, 0.01, { sx: 0.93, sy: 1.1 });
  else if (beard === 'goatee') s.ball(0.034, a.hair, 0, -0.128, 0.125, 'matte', { sy: 0.9, sz: 0.7 }, 10);
  if (beard === 'mustache' || beard === 'goatee') s.box(0.085, 0.018, 0.02, a.hair, 0, -0.063, 0.165);
  hair(s, a);
  const k = a.accessoryColor;
  switch (a.accessory) {
    case 'glasses':
    case 'sunglasses':
      for (const x of [-1, 1]) {
        s.add(new TorusGeometry(0.042, 0.006, 6, 20), k, 'gloss', x * 0.063, 0.006, 0.172);
        if (a.accessory === 'sunglasses') s.cyl(0.04, 0.04, 0.006, '#20242c', x * 0.063, 0.003, 0.17, 'gloss', { rx: Math.PI / 2 });
        s.box(0.008, 0.008, 0.17, k, x * 0.15, 0.006, 0.09, 'gloss', { ry: x * -0.18 });
      }
      s.box(0.03, 0.008, 0.008, k, 0, 0.008, 0.177, 'gloss');
      break;
    case 'headphones':
      s.add(new TorusGeometry(0.195, 0.016, 8, 26, Math.PI), k, 'gloss', 0, 0.02, -0.01);
      for (const x of [-1, 1]) s.cyl(0.058, 0.058, 0.045, k, x * 0.185, -0.03, -0.005, 'gloss', { rz: Math.PI / 2 });
      break;
    case 'cap':
      s.add(new SphereGeometry(HEAD * 1.13, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), k, 'fabric', 0, 0.045, -0.008, { sy: 0.92 });
      s.cyl(0.13, 0.13, 0.014, mix(k, '#000000', 0.15), 0, 0.045, 0.15, 'fabric', { sz: 0.95, rx: 0.12 });
      break;
    case 'beanie':
      s.add(new SphereGeometry(HEAD * 1.15, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), k, 'fabric', 0, 0.03, -0.012, { sy: 1.1 });
      s.add(new TorusGeometry(HEAD * 1.1, 0.024, 8, 26), mix(k, '#ffffff', 0.18), 'fabric', 0, 0.04, -0.01, { rx: Math.PI / 2 });
      break;
    case 'earrings':
      for (const x of [-1, 1]) s.ball(0.014, k, x * 0.168, -0.055, 0, 'metal', undefined, 8);
      break;
    case 'bow':
      for (const x of [-1, 1]) s.cyl(0.012, 0.045, 0.075, k, x * 0.05 + 0.06, 0.15, 0.03, 'fabric', { rz: x * 1.57 }, 10);
      s.ball(0.02, mix(k, '#000000', 0.15), 0.06, 0.187, 0.03, 'fabric', undefined, 8);
      break;
  }
}

function torso(s: Shape, a: Appearance): void {
  const f = a.look === 'f';
  const profile = [
    [0, -0.05], [0.13, -0.05], [f ? 0.158 : 0.15, 0], [f ? 0.126 : 0.146, 0.16], [f ? 0.158 : 0.172, 0.34], [f ? 0.15 : 0.172, 0.43], [0.1, 0.495], [0.055, 0.525], [0, 0.525],
  ].map(([x, y]) => new Vector2(x, y));
  const cloth = a.topStyle === 'shirt_tie' || a.topStyle === 'blouse' ? 'matte' : 'fabric';
  s.add(new LatheGeometry(profile, 18), a.top, cloth, 0, 0, 0, { sz: 0.68 });
  s.cyl(0.05, 0.055, 0.12, a.skin, 0, 0.49, 0);
  const front = (w: number, h: number, c: string, y: number, z = 0.105) => s.box(w, h, 0.03, c, 0, y, z, cloth, { rx: -0.05 });
  switch (a.topStyle) {
    case 'shirt_tie':
      s.add(new TorusGeometry(0.06, 0.017, 6, 18), '#ffffff', 'matte', 0, 0.515, 0, { rx: Math.PI / 2 });
      s.box(0.042, 0.03, 0.026, a.topAccent, 0, 0.462, 0.082).box(0.05, 0.27, 0.014, a.topAccent, 0, 0.185, 0.117, 'fabric', { rx: -0.03 });
      break;
    case 'hoodie':
      s.add(new TorusGeometry(0.09, 0.036, 8, 22), mix(a.top, '#000000', 0.1), 'fabric', 0, 0.49, -0.03, { rx: 1.25 });
      front(0.17, 0.11, mix(a.top, '#000000', 0.12), 0.06, 0.1);
      for (const x of [-0.03, 0.03]) s.cyl(0.005, 0.005, 0.12, a.topAccent, x, 0.33, 0.121, 'matte', undefined, 6);
      break;
    case 'jacket':
      front(0.1, 0.42, a.topAccent, 0.04, 0.103);
      for (const x of [-1, 1]) s.box(0.045, 0.2, 0.02, mix(a.top, '#ffffff', 0.12), x * 0.062, 0.27, 0.112, 'fabric', { rz: x * -0.22 });
      break;
    case 'polo':
      s.add(new TorusGeometry(0.062, 0.018, 6, 18), a.topAccent, 'fabric', 0, 0.508, 0.004, { rx: Math.PI / 2 });
      front(0.03, 0.12, mix(a.top, a.topAccent, 0.45), 0.35, 0.098);
      break;
    case 'sweater':
      s.add(new TorusGeometry(0.063, 0.02, 6, 18), a.topAccent, 'fabric', 0, 0.505, 0, { rx: Math.PI / 2 });
      break;
    default:
      s.add(new TorusGeometry(0.066, 0.012, 6, 18), a.topAccent, 'fabric', 0, 0.507, 0, { rx: Math.PI / 2 });
  }
  if (a.lanyard) {
    for (const x of [-1, 1]) s.box(0.016, 0.21, 0.008, a.lanyard, x * 0.032, 0.27, 0.12, 'matte', { rz: x * -0.2 });
    s.box(0.075, 0.1, 0.008, '#ffffff', 0, 0.17, 0.122).box(0.075, 0.025, 0.01, a.lanyard, 0, 0.245, 0.122);
  }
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

/**
 * O corpo é uma malha só, com um osso por articulação e cada ponto preso a um osso: uma chamada de desenho por pessoa.
 * Por isso o acabamento também é um só (o tecido e a pele têm o mesmo brilho).
 */
export class Person {
  /** Pés na origem, olhando para +Z. */
  readonly root = new Group();
  private readonly palette = new Palette();
  private readonly mesh: SkinnedMesh;
  private readonly body = new Bone();
  private readonly torso = new Bone();
  private readonly head = new Bone();
  private readonly arm = [new Bone(), new Bone()];
  private readonly fore = [new Bone(), new Bone()];
  private readonly leg = [new Bone(), new Bone()];
  private readonly shin = [new Bone(), new Bone()];
  private now: Joints = { ...REST };
  private seat = 0;
  private held: HeldItem = 'none';
  private heldMesh: Group | null = null;
  private placed = false;

  constructor(readonly look: Appearance, readonly costume?: Costume) {
    // com chapéu de fantasia, o cabelo alto e o boné dão lugar a ele
    const a: Appearance = costume && costume !== 'vampire' ? { ...look, accessory: ['cap', 'beanie', 'headphones', 'bow'].includes(look.accessory) ? 'none' : look.accessory, hairStyle: ['afro', 'spiky', 'mohawk', 'curly'].includes(look.hairStyle) ? 'short' : look.hairStyle } : look;
    const bones = [this.body, this.torso, this.head, ...this.arm, ...this.fore, ...this.leg, ...this.shin];
    const parts: [Bone, Shape][] = [];
    const build = (into: Bone, draw: (s: Shape) => void) => {
      const s = new Shape();
      draw(s);
      parts.push([into, s]);
    };
    const bare = a.bottomStyle === 'shorts' || a.bottomStyle === 'skirt';
    const shortSleeve = a.topStyle === 'tshirt' || a.topStyle === 'polo' || a.topStyle === 'blouse';
    build(this.torso, (s) => {
      torso(s, a);
      if (costume === 'vampire') drawCape(s);
    });
    build(this.head, (s) => {
      head(s, a);
      if (costume) drawHat(s, costume, HEAD);
    });
    build(this.body, (s) => {
      s.ball(0.148, a.bottom, 0, -0.01, 0, 'fabric', { sy: 0.72, sz: 0.78 });
      if (a.bottomStyle === 'skirt') s.cyl(0.135, 0.2, 0.24, a.bottom, 0, -0.22, 0.01, 'fabric', { sz: 0.85 }, 20);
    });
    [1, -1].forEach((side, i) => {
      build(this.arm[i], (s) => {
        s.ball(0.062, a.top, 0, -0.005, 0, 'fabric', undefined, 10);
        s.add(new CapsuleGeometry(0.044, UPPER - 0.03, 3, 9), shortSleeve ? a.skin : a.top, 'matte', 0, -UPPER / 2, 0);
        if (shortSleeve) s.cyl(0.056, 0.06, 0.13, a.top, 0, -0.14, 0, 'fabric', undefined, 10);
      });
      build(this.fore[i], (s) => {
        s.add(new CapsuleGeometry(0.037, FORE - 0.05, 3, 9), shortSleeve ? a.skin : a.top, 'matte', 0, -FORE / 2, 0);
        s.ball(0.043, a.skin, 0, -FORE - 0.012, 0.004, 'matte', { sx: 0.72, sy: 1.15 }, 9);
        s.ball(0.016, a.skin, side * -0.026, -FORE + 0.004, 0.026, 'matte', { sy: 1.5 }, 6);
      });
      build(this.leg[i], (s) => {
        s.add(new CapsuleGeometry(0.069, THIGH - 0.08, 3, 11), a.bottomStyle === 'skirt' ? a.skin : a.bottom, 'matte', 0, -THIGH / 2, 0);
      });
      build(this.shin[i], (s) => {
        s.add(new CapsuleGeometry(0.052, SHIN - 0.08, 3, 10), bare ? a.skin : a.bottom, 'matte', 0, -SHIN / 2, 0);
        s.box(0.105, 0.075, 0.225, a.shoes, 0, -SHIN - 0.062, 0.042, 'gloss', undefined, 0.034);
      });
      this.arm[i].position.set(side * 0.192, 0.425, 0);
      this.fore[i].position.y = -UPPER;
      this.arm[i].add(this.fore[i]);
      this.leg[i].position.set(side * 0.078, -0.02, 0);
      this.shin[i].position.y = -THIGH;
      this.leg[i].add(this.shin[i]);
      this.torso.add(this.arm[i]);
      this.body.add(this.leg[i]);
    });
    this.head.position.y = TORSO + 0.245;
    this.torso.add(this.head);
    this.body.add(this.torso);
    this.body.updateMatrixWorld(true);
    const pieces: BufferGeometry[] = [];
    const at = new Vector3();
    for (const [bone, s] of parts)
      for (const g of s.geometries().values()) {
        const n = g.getAttribute('position').count;
        const index = new Uint8Array(n * 4);
        const weight = new Uint8Array(n * 4);
        for (let v = 0; v < n; v++) {
          index[v * 4] = bones.indexOf(bone);
          weight[v * 4] = 255;
        }
        g.deleteAttribute('uv');
        g.setAttribute('skinIndex', new BufferAttribute(index, 4));
        g.setAttribute('skinWeight', new BufferAttribute(weight, 4, true));
        at.setFromMatrixPosition(bone.matrixWorld);
        pieces.push(g.translate(at.x, at.y, at.z));
      }
    this.mesh = levels(new SkinnedMesh(mergeGeometries(pieces)!, this.palette.get('matte')), 0.07);
    for (const g of pieces) g.dispose();
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.add(this.body);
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
    return this.body.position.y + TORSO + 0.245 + HEAD * 1.25;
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
    this.arm[0].rotation.set(-j.armL, 0, j.armLOut);
    this.arm[1].rotation.set(-j.armR, 0, -j.armROut);
    this.fore[0].rotation.x = -j.elbowL;
    this.fore[1].rotation.x = -j.elbowR;
    this.leg[0].rotation.x = -j.legL;
    this.leg[1].rotation.x = -j.legR;
    this.shin[0].rotation.x = j.kneeL;
    this.shin[1].rotation.x = j.kneeR;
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
        this.fore[1].add(this.heldMesh);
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
