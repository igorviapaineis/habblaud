import { describe, expect, it } from 'vitest';
import { roomTheme } from '../art/theme';
import { layoutRestroom } from '../world/layout/core';
import { layoutProjectRoom } from '../world/layout/room';
import { seasonProp } from './season';

const room = layoutProjectRoom({ id: 'sala', slot: 5, seed: 3 }, roomTheme(3));
const props = (theme: 'none' | 'christmas' | 'halloween', layout = room) => layout.furniture.map((f) => seasonProp(theme, f, layout)).filter(Boolean);

describe('enfeites das datas em 3D', () => {
  it('no Natal, uma árvore por área e um presente em cada planta baixa', () => {
    const count = (kind: string) => room.furniture.filter((f) => f.kind === kind).length;
    expect(count('plant_tall')).toBeGreaterThan(0);
    expect(props('christmas').filter((p) => p === 'tree')).toHaveLength(1);
    expect(props('christmas').filter((p) => p === 'gift')).toHaveLength(count('plant_small'));
  });

  it('não enfeita os banheiros nem fora de época', () => {
    expect(layoutRestroom().furniture.some((f) => f.kind.startsWith('plant'))).toBe(true);
    expect(props('halloween', layoutRestroom())).toEqual([]);
    expect(props('none')).toEqual([]);
  });
});
