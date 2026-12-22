// O trabalho do agente no cartão: ordem, corte, campos que saem e última entrega.
import { describe, expect, it } from 'vitest';
import { WORK_READ, workView } from './work';

describe('trabalho do agente', () => {
  it('ordena por situação, corta em cinco e conta todas', () => {
    const open = ['todo', 'in_review', 'todo', 'blocked', 'in_progress', 'todo', 'backlog'].map((status, i) => ({ identifier: `T-${i}`, title: `t${i}`, status, description: 'segredo', assigneeUserId: 'u1' }));
    const v = workView(open, []);
    expect(v.open.map((t) => t.code)).toEqual(['T-4', 'T-3', 'T-1', 'T-0', 'T-2']);
    expect(v).toMatchObject({ linked: true, total: 6 });
    expect([v.more, v.last]).toEqual([undefined, undefined]);
    // Só código, título e situação saem.
    expect(Object.keys(v.open[0]).sort()).toEqual(['code', 'status', 'title']);
  });

  it('a última entrega traz a data da conclusão, e o que parece segredo sai mascarado', () => {
    const v = workView([], [{ identifier: 'T-9', title: 'usar Bearer abcdefghijklmnop123456', status: 'done', completedAt: '2026-01-02T00:00:00.000Z', updatedAt: '2026-01-05T00:00:00.000Z' }]);
    expect(v.last).toEqual({ code: 'T-9', title: expect.not.stringContaining('abcdefghijklmnop'), at: Date.parse('2026-01-02T00:00:00.000Z') });
    expect(workView(Array(WORK_READ).fill({ title: 'x', status: 'todo' }), []).more).toBe(true);
  });
});
