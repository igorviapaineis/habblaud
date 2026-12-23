import { Color } from 'three';
import { describe, expect, it } from 'vitest';
import type { Appearance } from '../art/api';
import { appearanceFromSeed } from '../../../shared/world/appearance-flat';
import { CAST, Casting, castFor, fleshOf, toneOf } from './cast';

const crew = (n: number, roomId = 'sala') => Array.from({ length: n }, (_, i) => ({ id: `a${i}`, roomId, appearance: appearanceFromSeed(i * 7919) as Appearance, info: { kind: 'main' } }));

describe('elenco', () => {
  it('toda pessoa tem o arquivo dela', () => {
    const files = Object.keys(import.meta.glob('../../public/assets/3d/people/*.glb')).map((f) => f.replace(/.*\/|\.glb$/g, ''));
    expect(CAST.map((p) => p.file).sort()).toEqual(files.sort());
  });

  it('homem é homem e mulher é mulher, em 400 aparências', () => {
    for (let i = 0; i < 400; i++) {
      const a = appearanceFromSeed(i * 131) as Appearance;
      expect(castFor(a).look).toBe(a.look);
    }
  });

  it('a pele acertada chega ao tom do agente', () => {
    for (let i = 0; i < 400; i++) {
      const a = appearanceFromSeed(i * 131) as Appearance;
      const p = castFor(a);
      const [got, want] = [new Color(p.skin).multiply(toneOf(p, a.skin)), new Color(fleshOf(a.skin))];
      // a correção tem limite: no pior caso, um pouco mais clara que o tom pedido
      expect(got.g / want.g, `${p.file} ${a.skin}`).toBeLessThan(1.6);
      expect(got.g / want.g, `${p.file} ${a.skin}`).toBeGreaterThan(0.8);
    }
  });
});

describe('quem é quem no prédio', () => {
  it('ninguém se repete numa sala de oito', () => {
    for (let k = 0; k < 20; k++) {
      const c = new Casting();
      const people = crew(8).map((p, i) => ({ ...p, appearance: appearanceFromSeed(k * 1000 + i) as Appearance }));
      c.sync(people);
      expect(new Set(people.map((p) => c.of(p.id).file)).size).toBe(8);
    }
  });

  it('a ordem de chegada não muda nada, e quem chega depois não troca o rosto dos outros', () => {
    const people = crew(8);
    const [x, y] = [new Casting(), new Casting()];
    x.sync(people);
    y.sync([...people].reverse());
    const faces = (c: Casting) => people.map((p) => c.of(p.id).file);
    expect(faces(y)).toEqual(faces(x));
    const before = faces(x);
    x.sync([...crew(12).slice(8), ...people]);
    expect(faces(x)).toEqual(before);
  });
});
