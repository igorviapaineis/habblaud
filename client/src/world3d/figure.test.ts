import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { loft, tube } from './figure';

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
    const p = loft([0, 1].map((y) => [...arc(1, y), ...arc(0.95, y).reverse()]), true).getAttribute('position');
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
