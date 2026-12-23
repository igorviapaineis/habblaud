import { describe, expect, it } from 'vitest';
import type { HeldItem, Pose } from '../art/api';
import { DESK_H } from './furniture';
import { tune } from './person';

const POSES = ['stand', 'walk', 'run', 'sit', 'type', 'sleep', 'drink', 'use', 'raise_hand', 'talk', 'stretch', 'read', 'play', 'wait', 'cheer', 'laugh', 'game', 'rps', 'groom', 'sulk'] as const satisfies readonly Pose[];
const HELD = ['none', 'coffee', 'water', 'papers', 'laptop', 'book', 'box', 'paddle', 'popcorn', 'controller', 'rock', 'paper', 'scissors', 'phone', 'lipstick', 'comb'] as const satisfies readonly HeldItem[];
const TIMES = Array.from({ length: 40 }, (_, i) => i * 0.37);

describe('ajustes da pose', () => {
  it('toda pose, com tudo o que se segura, dá alvos que o braço alcança', () => {
    for (const pose of POSES)
      for (const held of HELD)
        for (const seated of [false, true])
          for (const t of TIMES) {
            const o = tune(pose, seated, held, t);
            const name = `${pose} ${held} ${seated}`;
            for (const k of ['lean', 'twist', 'nod', 'turn', 'lift'] as const) expect(Math.abs(o[k]), `${name} ${k}`).toBeLessThan(0.7);
            for (const r of [o.left, o.right]) {
              if (!r || r.floor) continue;
              // o ombro fica a 0,5 m do quadril e a 0,18 do meio; o braço esticado tem uns 0,55
              expect(Math.hypot(r.x - 0.18, r.y - 0.5, r.z), name).toBeLessThan(0.66);
            }
          }
  });

  it('quem digita ou dorme na mesa fica com os pulsos acima do tampo', () => {
    for (const pose of ['type', 'sleep'] as const)
      for (const t of TIMES) for (const r of Object.values(tune(pose, true, 'none', t)).filter((v) => v && typeof v === 'object')) expect((r as { y: number }).y).toBeGreaterThan(DESK_H + 0.04);
  });

  it('com algo na mão, a mão direita não fica solta', () => {
    for (const held of HELD) if (held !== 'none') expect(tune('stand', false, held, 1).right, held).not.toBeNull();
  });
});
