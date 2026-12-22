import { describe, expect, it } from 'vitest';
import { TILE } from '../art/api';
import { roomTheme } from '../art/theme';
import { layoutProjectRoom } from '../world/layout/room';
import { furnitureCenter } from './furniture';
import { direction, fitDistance, FLOOR, onFloor, standOf, wallCut } from './view';

const layout = layoutProjectRoom({ id: 'sala', slot: 0, seed: 3 }, roomTheme(3));

describe('lugar do agente na sala 3D', () => {
  it('sentado, fica no assento que a simulação reservou, dentro do piso', () => {
    const desks = layout.spots.filter((s) => s.kind === 'desk');
    expect(desks.length).toBeGreaterThan(0);
    for (const spot of desks) {
      const chair = layout.furniture.find((f) => f.id === spot.furnitureId)!;
      const at = standOf({ x: spot.x, y: spot.y, dir: spot.dir, seated: true, offX: 0, offY: 0 }, layout.rect, spot, chair);
      const c = furnitureCenter(chair, layout.rect);
      expect(Math.hypot(at.x - c.x, at.z - c.z)).toBeLessThan(0.25);
      expect(at.seat).toBeGreaterThan(0.3);
      expect(onFloor(at.x, at.z)).toBe(true);
    }
  });

  it('em pé, segue a posição da simulação; no corredor, está fora da sala', () => {
    const at = (tx: number, ty: number) => standOf({ x: tx * TILE, y: ty * TILE, dir: 'left', seated: false, offX: 0, offY: 0 }, layout.rect);
    const inside = at(layout.rect.x + 5, layout.rect.y + 9);
    expect(inside).toMatchObject({ x: 5, z: 9, seat: 0 });
    expect(onFloor(inside.x, inside.z)).toBe(true);
    const hall = at(layout.rect.x + 8, layout.rect.y + 13);
    expect(onFloor(hall.x, hall.z)).toBe(false);
  });
});

describe('paredes que abaixam', () => {
  const sides = { norte: { x: 0, z: -1 }, sul: { x: 0, z: 1 }, leste: { x: 1, z: 0 }, oeste: { x: -1, z: 0 } };
  const cut = (azimuth: number) => Object.entries(sides).filter(([, n]) => wallCut(n, direction(azimuth, 0.7), false)).map(([k]) => k);

  it('abaixa só as que ficam entre a câmera e a sala', () => {
    expect(cut(0)).toEqual(['sul']);
    expect(cut(Math.PI / 4)).toEqual(['sul', 'leste']);
    expect(cut(Math.PI)).toEqual(['norte']);
    expect(cut(-Math.PI / 2)).toEqual(['oeste']);
  });

  it('não pisca no limite', () => {
    const edge = direction(0.08, 0.7);
    expect(wallCut(sides.leste, edge, true)).toBe(true);
    expect(wallCut(sides.leste, edge, false)).toBe(false);
  });
});

describe('enquadramento', () => {
  it('a sala inteira cabe na área livre, em qualquer ângulo', () => {
    const size = { x: FLOOR.x1 - FLOOR.x0, y: 2.7, z: FLOOR.z1 - FLOOR.z0 };
    const tanY = Math.tan((14 * Math.PI) / 180);
    for (const aspect of [0.5, 1, 1.8])
      for (let a = 0; a < 6.28; a += 0.4) {
        const dir = direction(a, 0.7);
        const d = fitDistance(size, dir, tanY, aspect, 1);
        // de frente para a caixa, a metade da largura nunca passa da borda
        expect(d).toBeGreaterThan(0);
        const right = { x: dir.z / Math.hypot(dir.x, dir.z), z: -dir.x / Math.hypot(dir.x, dir.z) };
        for (const sx of [-0.5, 0.5])
          for (const sz of [-0.5, 0.5]) {
            const x = size.x * sx;
            const z = size.z * sz;
            const depth = d - (x * dir.x + z * dir.z) - (size.y / 2) * dir.y;
            expect(Math.abs(x * right.x + z * right.z)).toBeLessThanOrEqual(depth * tanY * aspect + 1e-6);
          }
      }
  });
});
