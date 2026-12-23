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

  it('quem muda de sala conta na sala nova: o novato igual a ele ganha outro rosto', () => {
    for (let i = 0; i < 50; i++) {
      const c = new Casting();
      const [a] = crew(1, 'antiga').map((p) => ({ ...p, appearance: appearanceFromSeed(i) as Appearance }));
      c.sync([a]);
      a.roomId = 'nova';
      const b = { ...a, id: 'novato', appearance: { ...a.appearance } };
      c.sync([a, b]);
      expect(c.of('novato').file).not.toBe(c.of(a.id).file);
    }
  });

  it('o rosto continua o mesmo ao reabrir a página, mesmo sem os colegas', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    for (let k = 0; k < 60; k++) {
      box.clear();
      const people = crew(8).map((p, i) => ({ ...p, appearance: appearanceFromSeed(k * 1000 + i) as Appearance }));
      const first = new Casting(store);
      first.sync(people);
      const again = new Casting(store);
      again.sync(people.slice(5).map((p) => ({ ...p, appearance: { ...p.appearance } })));
      for (const p of people.slice(5)) expect(again.of(p.id).file).toBe(first.of(p.id).file);
    }
  });

  it('quem tem rosto guardado escolhe antes do novato que chega junto', () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v) };
    for (let i = 0; i < 50; i++) {
      box.clear();
      const old = { ...crew(1)[0], id: 'z', appearance: appearanceFromSeed(i) as Appearance };
      new Casting(store).sync([old]);
      const c = new Casting(store);
      c.sync([{ ...old, id: 'a', appearance: { ...old.appearance } }, { ...old, appearance: { ...old.appearance } }]);
      expect(c.of('a').file).not.toBe(c.of('z').file);
    }
  });

  it('o que está guardado errado, ou sem espaço para guardar, não atrapalha', () => {
    for (const junk of ['{', '{"a":1}', '[["a0",0,"Ninguem"],7]']) {
      const c = new Casting({ getItem: () => junk, setItem: () => { throw new Error('cheio'); } });
      c.sync(crew(3));
      expect(c.of('a0')).toBeDefined();
    }
  });
});
