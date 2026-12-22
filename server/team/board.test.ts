import { describe, expect, it } from 'vitest';
import { boardPaths, boardView, BOARD_READ } from './board';

const NOW = Date.parse('2026-01-10T12:00:00.000Z');
const who = (r: Record<string, unknown>) => (r.assigneeAgentId === 'a1' ? { name: 'Ada', agentId: 'paperclip:a1' } : {});

describe('mural', () => {
  it('monta metas, contagens e travadas campo a campo', () => {
    const v = boardView(
      {
        goals: [
          { title: 'equipe', status: 'active', level: 'team', ownerAgentId: 'x', description: 'segredo' },
          { title: 'empresa', status: 'active', level: 'company' },
          { title: 'futura', status: 'planned', level: 'company' },
          { title: 'feita', status: 'achieved', level: 'company' },
        ],
        open: [{ status: 'todo' }, { status: 'in_review' }, { status: 'todo' }, { status: 'in_progress', billingCode: 'x' }],
        done: [
          { status: 'done', completedAt: '2026-01-09T00:00:00.000Z' },
          // Mexida nesta semana, mas concluída antes: não conta.
          { status: 'done', completedAt: '2025-12-01T00:00:00.000Z' },
        ],
        blocked: [
          { status: 'blocked', identifier: 'T-2', title: 'nova', updatedAt: '2026-01-08T00:00:00.000Z' },
          { status: 'blocked', identifier: 'T-1', title: 'velha', updatedAt: '2026-01-01T00:00:00.000Z', assigneeAgentId: 'a1', billingCode: 'x' },
        ],
        more: new Set(['open']),
      },
      NOW,
      who,
    );
    expect(v).toEqual({
      linked: true,
      at: NOW,
      goals: { active: [{ title: 'empresa', level: 'company' }, { title: 'equipe', level: 'team' }], total: 2, planned: 1 },
      open: { in_progress: 1, in_review: 1, todo: 2, more: true },
      done: { total: 1 },
      blocked: {
        list: [
          { code: 'T-1', title: 'velha', who: 'Ada', agentId: 'paperclip:a1', at: Date.parse('2026-01-01T00:00:00.000Z') },
          { code: 'T-2', title: 'nova', at: Date.parse('2026-01-08T00:00:00.000Z') },
        ],
        total: 2,
      },
    });
  });

  it('a parte que não foi lida some; as outras ficam', () => {
    expect(boardView({ goals: [], more: new Set() }, NOW, who)).toEqual({ linked: true, at: NOW, goals: { active: [], total: 0, planned: 0 } });
  });

  it('não pede o resumo com custo e limita cada leitura', () => {
    const p = boardPaths('co', NOW);
    expect(Object.values(p).join(' ')).not.toMatch(/dashboard|cost|budget/);
    for (const part of [p.open, p.blocked, p.done]) expect(part).toContain(`limit=${BOARD_READ}`);
    expect(p.done).toContain('updatedSince=2026-01-03T12%3A00%3A00.000Z');
  });
});
