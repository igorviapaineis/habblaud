import { describe, expect, it } from 'vitest';
import { Meter, WINDOW } from './quality';

const run = (m: Meter, ratio: number, frames: number) => Array.from({ length: frames }, () => m.push(ratio)).some(Boolean);

describe('degraus do 3D', () => {
  it('máquina que acompanha fica no melhor, mesmo com engasgos', () => {
    const m = new Meter();
    for (let i = 0; i < 20; i++) {
      run(m, 1, WINDOW - 20);
      run(m, 9, 20);
    }
    expect(m.level).toBe(2);
  });

  it('desce um degrau de cada vez e para no que funciona', () => {
    const m = new Meter();
    run(m, 2.5, WINDOW);
    expect(m.level).toBe(1);
    expect(run(m, 1.1, WINDOW * 10)).toBe(false);
    expect(m.level).toBe(1);
  });

  it('só desiste do 3D no último degrau, e muito lento', () => {
    const m = new Meter();
    expect(run(m, 4, WINDOW * 20)).toBe(false);
    expect(m.level).toBe(0);
    expect(run(m, 8, WINDOW)).toBe(true);
  });

  it('o tempo de montagem não conta', () => {
    const m = new Meter();
    for (let i = 0; i < 10; i++) {
      run(m, 9, WINDOW - 1);
      m.reset();
    }
    expect(m.level).toBe(2);
  });
});
