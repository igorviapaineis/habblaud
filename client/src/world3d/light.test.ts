import { BoxGeometry, Mesh, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { TILE } from '../art/api';
import { layoutExterior } from '../world/layout/exterior';
import { heightMap, kindOf, TALL, UV_STEPS } from './light';
import { slopes } from './pattern';
import { bevelBox, lay, levels, Shape, simplify } from './shape';

describe('caixa chanfrada', () => {
  const g = bevelBox(1, 0.5, 2, 0.05);
  const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];

  it('tem o tamanho pedido e 44 triângulos', () => {
    g.computeBoundingBox();
    expect(g.boundingBox!.getSize(new Vector3()).toArray()).toEqual([1, 0.5, 2].map((v) => expect.closeTo(v, 5)));
    expect(p.count / 3).toBe(44);
  });

  it('todas as faces e normais apontam para fora', () => {
    for (let i = 0; i < p.count; i += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(p, i + k));
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      expect(face.length()).toBeGreaterThan(0);
      expect(face.dot(a)).toBeGreaterThan(0);
      for (let k = 0; k < 3; k++) expect(new Vector3().fromBufferAttribute(n, i + k).dot(face)).toBeGreaterThan(0);
    }
  });
});

describe('acabamentos no mesmo material', () => {
  it('tudo que é opaco vira uma malha, com o acabamento no quarto canal da cor', () => {
    const s = new Shape();
    s.slab(1, 1, 1, '#ffffff', 0, 0, 0, 'matte').slab(1, 1, 1, '#ffffff', 2, 0, 0, 'gloss').slab(1, 1, 1, '#ffffff', 4, 0, 0, 'metal').slab(1, 1, 1, '#ffffff', 6, 0, 0, 'leaf');
    const out = s.geometries();
    expect([...out.keys()]).toEqual(['matte', 'leaf']);
    const c = out.get('matte')!.getAttribute('color');
    expect([0, 36, 72].map((i) => Math.round(c.getW(i) * 255))).toEqual([kindOf('matte'), kindOf('gloss'), kindOf('metal')]);
  });

  it('o padrão tem o mesmo tamanho em toda peça e corre no comprimento dela', () => {
    for (const size of [[2, 0.1, 0.1], [0.1, 2, 0.1], [0.1, 0.1, 2], [0.5, 0.1, 0.1]] as const) {
      const uv = lay(new BoxGeometry(...size).toNonIndexed(), new Vector3(1, 1, 1), 1, 0);
      const span = (k: number) => {
        const list = Array.from({ length: uv.length / 2 }, (_, i) => uv[i * 2 + k] / UV_STEPS);
        return Math.max(...list) - Math.min(...list);
      };
      expect(span(0)).toBeCloseTo(Math.max(...size), 1);
      expect(span(1)).toBeCloseTo(0.1, 1);
    }
  });

  it('peça de centenas de tiles não estoura o inteiro da UV', () => {
    const uv = lay(new BoxGeometry(620, 0.1, 6).toNonIndexed(), new Vector3(1, 1, 1), 0.8, 0.9);
    const wide = Math.max(...uv.filter((_, i) => i % 2 === 0)) - Math.min(...uv.filter((_, i) => i % 2 === 0));
    const deep = Math.max(...uv.filter((_, i) => i % 2 === 1)) - Math.min(...uv.filter((_, i) => i % 2 === 1));
    expect(wide / deep).toBeCloseTo(620 / 6, 0);
  });

  it('a escala da peça conta na medida do padrão', () => {
    const uv = lay(new BoxGeometry(1, 0.1, 0.1).toNonIndexed(), new Vector3(3, 1, 1), 1, 0);
    expect(Math.max(...uv) - Math.min(...uv)).toBe(3 * UV_STEPS);
  });
});

describe('relevo', () => {
  it('a inclinação aponta para o lado que sobe, e o plano fica no meio', () => {
    const out = new Uint8Array(4 * 4 * 4);
    slopes([0, 0.2, 0, 0].flatMap((v) => [v, v, v, v]), 4, 4, out);
    // sobe da linha 0 para a 1 e desce da 1 para a 2; ao longo de u nada muda
    expect(out[1]).toBeGreaterThan(128);
    expect(out[2 * 16 + 1]).toBeLessThan(127);
    for (let i = 0; i < 16; i++) expect(out[i * 4]).toBe(128);
  });
});

describe('malha simplificada', () => {
  it('some com o que cabe numa célula e mantém o que é grande', () => {
    const small = [0, 0, 0, 0.01, 0, 0, 0, 0.01, 0];
    const big = [0, 0, 0, 1, 0, 0, 0, 1, 0];
    expect(simplify(small, 0.05).length).toBe(0);
    expect(simplify(big, 0.05).length).toBe(6);
    expect(simplify([...small, ...big], 0.05).length).toBe(6);
  });

  it('haste fina e comprida continua lá', () => {
    const pole = (h: number) => [0, 0, 0, 0.01, 0, 0, 0, h, 0];
    expect(simplify(pole(2), 0.05).length).toBe(6);
    expect(simplify(pole(0.2), 0.05).length).toBe(0);
  });

  it('não junta vértices de ossos diferentes', () => {
    const p = [0, 0, 0, 0, 0, 0, 0.2, 0, 0];
    expect(simplify(p, 0.05).length).toBe(0);
    expect(simplify(p, 0.05, (i) => i).length).toBe(6);
  });

  it('fica depois da completa, que é o que se desenha de perto', () => {
    const s = new Shape();
    s.ball(0.02, '#ffffff', 0, 0, 0).box(1, 1, 1, '#ffffff', 0, 0, 0);
    const g = [...s.geometries().values()][0];
    const before = Array.from(g.getAttribute('position').array);
    const mesh = levels(new Mesh(g));
    const { fine, coarse } = g.userData;
    expect(g.drawRange).toEqual({ start: 0, count: fine });
    expect(Array.from(g.getAttribute('position').array).slice(0, before.length)).toEqual(before);
    expect(coarse).toBeGreaterThan(0);
    expect(coarse).toBeLessThan(fine);
    for (const a of Object.values(g.attributes)) expect(a.count).toBe(fine + coarse);
    (mesh.onBeforeShadow as () => void)();
    expect(g.drawRange).toEqual({ start: fine, count: coarse });
    (mesh.onBeforeRender as () => void)();
    expect(g.drawRange).toEqual({ start: 0, count: fine });
  });
});

describe('postes', () => {
  it('ficam em fila, com o mesmo espaço entre eles: a conta da luz usa só o primeiro e o passo', () => {
    const lamps = layoutExterior(10).props.filter((p) => p.kind === 'lamp');
    const step = lamps[1].x - lamps[0].x;
    expect(step).toBeGreaterThan(TILE);
    lamps.forEach((l, i) => expect([l.x, l.y]).toEqual([lamps[0].x + i * step, lamps[0].y]));
  });
});

describe('mapa de alturas', () => {
  const map = heightMap(10, 20, 4, 3, [{ x0: 11, x1: 12, z0: 21, z1: 22, top: 1 }]);
  const at = (x: number, z: number, channel = 1) => (map.data[(Math.floor((z - 20) * 10) * map.w + Math.floor((x - 10) * 10)) * 2 + channel] / 255) * TALL;

  it('cobre a área, com o móvel no lugar dele', () => {
    expect([map.w, map.h]).toEqual([40, 30]);
    expect(at(11.5, 21.5, 0)).toBeCloseTo(1, 1);
    expect(at(13.5, 22.5)).toBe(0);
  });

  it('a penumbra passa da borda do móvel e diminui com a distância', () => {
    expect(at(12.1, 21.5)).toBeGreaterThan(at(12.3, 21.5));
    expect(at(12.3, 21.5)).toBeGreaterThan(0);
    expect(at(12.3, 21.5, 0)).toBe(0);
  });

  it('o lado de fora da parede não escurece', () => {
    const block = [{ x0: 0, x1: 4, z0: 0, z1: 4, top: 1 }];
    const [open, shut] = [heightMap(-1, -1, 6, 6, block), heightMap(-1, -1, 6, 6, block, 1)];
    const outside = (30 * 60 + 8) * 2 + 1;
    expect(open.data[outside]).toBeGreaterThan(0);
    expect(shut.data[outside]).toBe(0);
    expect(shut.data[(30 * 60 + 12) * 2 + 1]).toBe(open.data[(30 * 60 + 12) * 2 + 1]);
  });

  it('peça mais alta que o limite satura, e fora da área não quebra', () => {
    const tall = heightMap(0, 0, 1, 1, [{ x0: -5, x1: 5, z0: -5, z1: 5, top: 9 }]);
    expect(Math.max(...tall.data)).toBe(255);
    expect(heightMap(0, 0, 1, 1, [{ x0: 8, x1: 9, z0: 8, z1: 9, top: 1 }]).data.every((v) => v === 0)).toBe(true);
  });
});
