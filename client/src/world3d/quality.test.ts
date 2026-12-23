import { describe, expect, it } from 'vitest';
import { Meter, PROBE, WINDOW } from './quality';

const FRAME = 1000 / 60;
/** Desenha `frames` quadros de `ms`; a cada aviso de lentidão, mede o navegador parado (`idle` ms por quadro). */
const run = (m: Meter, ms: number, frames: number, idle = FRAME, due = 0) => {
  let hopeless = false;
  for (let i = 0; i < frames; i++) if (m.push(ms, due)) hopeless = m.judge(Array.from({ length: PROBE }, () => idle)) || hopeless;
  return hopeless;
};

describe('degraus do 3D', () => {
  it('máquina que acompanha fica no melhor, mesmo com engasgos', () => {
    const m = new Meter();
    for (let i = 0; i < 20; i++) {
      run(m, FRAME, WINDOW - 20);
      run(m, FRAME * 9, 20);
    }
    expect(m.level).toBe(2);
  });

  it('desce um degrau de cada vez e para no que funciona', () => {
    const m = new Meter();
    run(m, FRAME * 2.5, WINDOW);
    expect(m.level).toBe(1);
    expect(run(m, FRAME * 1.1, WINDOW * 10)).toBe(false);
    expect(m.level).toBe(1);
  });

  it('só desiste do 3D no último degrau, e muito lento', () => {
    const m = new Meter();
    expect(run(m, FRAME * 4, WINDOW * 20)).toBe(false);
    expect(m.level).toBe(0);
    expect(run(m, FRAME * 8, WINDOW)).toBe(true);
  });

  it('navegador preso em 30 quadros (economia de bateria) não é máquina lenta', () => {
    const m = new Meter();
    expect(run(m, FRAME * 2, WINDOW * 20, FRAME * 2)).toBe(false);
    expect(m.level).toBe(2);
    // e ali a lentidão de verdade continua contando
    run(m, 120, WINDOW, FRAME * 2);
    expect(m.level).toBe(1);
  });

  it('computador travado por outro programa desce, mesmo com o navegador lento parado', () => {
    const m = new Meter();
    expect(run(m, 300, WINDOW * 5, 200)).toBe(true);
    expect(m.level).toBe(0);
  });

  it('ritmo pedido pela página não é atraso, e o tempo de montagem não conta', () => {
    const m = new Meter();
    run(m, FRAME * 2, WINDOW * 5, FRAME, FRAME * 2);
    for (let i = 0; i < 10; i++) {
      run(m, FRAME * 9, WINDOW - 1);
      m.reset();
    }
    expect(m.level).toBe(2);
  });
});
