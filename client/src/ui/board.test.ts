import { describe, expect, it } from 'vitest';
import { counts, isBoardRoom, stuckFor } from './board';

const DAY = 86_400_000;

describe('mural', () => {
  it('diz há quanto tempo a tarefa travada não muda', () => {
    const now = 100 * DAY;
    expect(stuckFor(now - DAY / 2, now)).toBe('mudou hoje');
    expect(stuckFor(now - DAY, now)).toBe('sem novidade há 1 dia');
    expect(stuckFor(now - 9.9 * DAY, now)).toBe('sem novidade há 9 dias');
  });

  it('a parte que não foi lida fica sem número, nunca zero', () => {
    const c = counts({ linked: true, at: 0, open: { in_progress: 2, in_review: 0, todo: 300, more: true } });
    expect(c.open.map((x) => [x.n, !!x.more])).toEqual([[2, true], [0, true], [undefined, false], [300, true]]);
    expect(c.done.n).toBeUndefined();
  });

  it('reconhece a sala da Diretoria pelo nome', () => {
    expect([' Diretoria ', 'DIRETORIA', 'Empresa · Diretoria', 'Diretoria · Marketing', 'Marketing', undefined].map(isBoardRoom)).toEqual([true, true, true, false, false, false]);
  });
});
