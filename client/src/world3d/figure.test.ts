import { type SkinnedMesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import type { Appearance, HeldItem, Pose } from '../art/api';
import { BONE, BONES, loft, tube } from './figure';
import { DESK_H, SEAT_Y } from './furniture';
import { joints, Person } from './person';
import type { Costume } from './season';

const HAIR = ['short', 'buzz', 'spiky', 'side_part', 'long', 'bob', 'ponytail', 'bun', 'curly', 'afro', 'mohawk', 'bald', 'wavy', 'pigtails'] as const satisfies readonly Appearance['hairStyle'][];
const TOPS = ['tshirt', 'shirt_tie', 'hoodie', 'sweater', 'jacket', 'polo', 'blouse'] as const satisfies readonly Appearance['topStyle'][];
const FACES = ['none', 'stubble', 'beard', 'mustache', 'goatee'] as const;
const EXTRAS = ['none', 'glasses', 'sunglasses', 'headphones', 'cap', 'beanie', 'earrings', 'bow'] as const satisfies readonly Appearance['accessory'][];
const POSES = ['stand', 'walk', 'run', 'sit', 'type', 'sleep', 'drink', 'use', 'raise_hand', 'talk', 'stretch', 'read', 'play', 'wait', 'cheer', 'laugh', 'game', 'rps', 'groom', 'sulk'] as const satisfies readonly Pose[];
const HELD = ['none', 'coffee', 'water', 'papers', 'laptop', 'book', 'box', 'paddle', 'popcorn', 'controller', 'rock', 'paper', 'scissors', 'phone', 'lipstick', 'comb'] as const satisfies readonly HeldItem[];
const COSTUMES: (Costume | undefined)[] = [undefined, 'santa', 'witch', 'pumpkin', 'vampire'];

const looks = Array.from({ length: 24 }, (_, i): [Appearance, Costume | undefined] => [
  {
    skin: '#d9a178', hair: '#5a3a22', eyes: '#4a3524', top: '#3f6fb0', topAccent: '#ffffff', bottom: '#3a4152', shoes: '#33302e', accessoryColor: '#2b2b33',
    hairStyle: HAIR[i % 14], topStyle: TOPS[i % 7], look: i % 2 ? 'f' : 'm', facialHair: FACES[i % 5], accessory: EXTRAS[i % 8], lanyard: i % 3 ? null : '#3d9be0', bottomStyle: (['pants', 'shorts', 'skirt'] as const)[i % 3],
  },
  COSTUMES[(i >> 1) % 5],
]);

const bodyOf = (p: Person) => p.root.getObjectByProperty('isSkinnedMesh', true) as SkinnedMesh;

describe('peças em anéis', () => {
  it('as faces apontam para fora, qualquer que seja o sentido dos anéis', () => {
    for (const way of [1, -1]) {
      const g = loft([0, 1, 2].map((y) => Array.from({ length: 8 }, (_, i): [number, number, number] => [Math.cos((way * i * Math.PI) / 4), y, Math.sin((way * i * Math.PI) / 4)])));
      const p = g.getAttribute('position');
      const inside = new Vector3(0, 1, 0);
      for (let i = 0; i < p.count; i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
        expect(b.clone().sub(a).cross(c.clone().sub(a)).dot(a.clone().sub(inside))).toBeGreaterThan(0);
      }
    }
  });

  it('pano em curva fecha a espessura, sem tampar o vão', () => {
    const arc = (r: number, y: number) => Array.from({ length: 9 }, (_, i): [number, number, number] => [Math.sin((i / 4 - 1) * 1.5) * r, y, -Math.cos((i / 4 - 1) * 1.5) * r]);
    const p = loft([0, 1].map((y) => [...arc(1, y), ...arc(0.95, y).reverse()]), undefined, true).getAttribute('position');
    let lid = 0;
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
      lid += Math.max(0, b.sub(a).cross(c.sub(a)).y / 2);
    }
    // só a ponta de cima: a área do arco de 1 até 0,95
    expect(lid).toBeCloseTo((3 * (1 - 0.95 ** 2)) / 2, 2);
  });

  it('a trama fecha a volta sem dobrar de lado na emenda', () => {
    const uv = tube([[0, 0, 0, 0.1, 0.1], [0, 1, 0, 0.1, 0.1]], 10).getAttribute('uv');
    // só os lados: 10 fatias de dois triângulos; nas tampas a volta toda cabe num leque
    for (let i = 0; i < uv.count; i += 3) {
      const v = [0, 1, 2].map((k) => uv.getY(i + k));
      if (v.every((x) => x > 0)) expect(Math.max(...v) - Math.min(...v)).toBeLessThan(0.1);
    }
  });
});

describe('personagem', () => {
  it('toda aparência fecha: sem número inválido, com os pesos somando 1 e os pés no chão', () => {
    for (const [a, costume] of looks) {
      const { geometry } = bodyOf(new Person(a, costume));
      const name = `${a.hairStyle} ${a.topStyle} ${a.accessory} ${costume}`;
      for (const key of ['position', 'normal', 'uv']) expect(geometry.getAttribute(key).array.some((v) => !Number.isFinite(v)), `${name} ${key}`).toBe(false);
      const [bone, weight, pos] = [geometry.getAttribute('skinIndex').array, geometry.getAttribute('skinWeight').array, geometry.getAttribute('position').array];
      let [low, bad] = [9, 0];
      for (let i = 0; i < bone.length; i += 4) {
        if (weight[i] + weight[i + 1] + weight[i + 2] + weight[i + 3] !== 255 || Math.max(bone[i], bone[i + 1], bone[i + 2], bone[i + 3]) >= BONES) bad++;
        low = Math.min(low, pos[(i / 4) * 3 + 1]);
      }
      expect(bad, name).toBe(0);
      expect(low, name).toBeCloseTo(-0.8, 1);
    }
  });

  it('o antebraço segura a mão, e a dobra passa de um osso para o outro pelo de meio ângulo', () => {
    const { geometry } = bodyOf(new Person(looks[0][0]));
    const [bone, weight, pos] = ['skinIndex', 'skinWeight', 'position'].map((k) => geometry.getAttribute(k));
    const pull = new Map<number, [number, number]>();
    for (let i = 0; i < pos.count; i++) {
      if (pos.getX(i) < 0.12) continue;
      for (let k = 0; k < 4; k++) {
        if (!weight.getComponent(i, k)) continue;
        const [lo, hi] = pull.get(bone.getComponent(i, k)) ?? [9, -9];
        pull.set(bone.getComponent(i, k), [Math.min(lo, pos.getY(i)), Math.max(hi, pos.getY(i))]);
      }
    }
    expect(pull.get(BONE.fore)![1]).toBeLessThanOrEqual(0.16);
    expect(pull.get(BONE.arm)![0]).toBeGreaterThanOrEqual(0.15);
    expect(pull.get(BONE.elbow)![0]).toBeLessThan(0.155);
    expect(pull.get(BONE.elbow)![1]).toBeGreaterThan(0.155);
  });

  it('toda pose, com tudo o que se segura, dá ângulos válidos', () => {
    for (const pose of POSES)
      for (const held of HELD)
        for (const seated of [false, true])
          for (const t of [0, 0.37, 91.4]) for (const [k, v] of Object.entries(joints(pose, seated, held, t))) expect(Number.isFinite(v), `${pose} ${held} ${k}`).toBe(true);
  });

  it('quem digita pousa as mãos no teclado, sem furar a mesa', () => {
    const p = new Person(looks[0][0]);
    for (let i = 0; i < 40; i++) p.update({ x: 0, z: 0, seat: SEAT_Y.office_chair!, yaw: 0 }, 'type', 'none', 1 + i / 40, 0.5);
    p.root.updateMatrixWorld(true);
    const body = bodyOf(p);
    const [bone, at] = [body.geometry.getAttribute('skinIndex'), new Vector3()];
    let low = 9;
    for (let i = 0; i < body.geometry.userData.fine; i++) {
      if (bone.getX(i) < BONE.fore || bone.getX(i) > BONE.fore + 1) continue;
      low = Math.min(low, body.localToWorld(body.getVertexPosition(i, at)).y);
    }
    expect(low).toBeGreaterThan(DESK_H + 0.005);
    expect(low).toBeLessThan(DESK_H + 0.06);
  });
});
