import { describe, expect, it } from 'vitest';
import type { InboxItem } from '../../shared/types';
import { byQueue, issueLinks, reasonText, returnAgent, ReviewAgents } from './queue';

const item = (kind: InboxItem['kind'], since?: number): InboxItem => ({ ref: `${kind}${since ?? ''}`, kind, title: 't', account: 'c1', ...(since ? { since } : {}) });
const review = (issueId: string, since = 1) => ({ kind: 'review' as const, issueId, item: item('review', since) }) as { kind: 'review'; issueId: string; item: InboxItem; reviewer?: string };

describe('fila de decisão', () => {
  it('põe primeiro o que trava alguém e, em cada grupo, a mais antiga', () => {
    const list = [item('sent', 1), item('task', 1), item('review', 5), item('review'), item('other', 2), item('question', 9), item('blocked', 3), item('recovery', 7)];
    expect(list.sort(byQueue).map((i) => i.ref)).toEqual(['blocked3', 'recovery7', 'question9', 'other2', 'review5', 'review', 'task1', 'sent1']);
  });

  it('quem entregou: a política, o último agente que comentou ou quem criou', () => {
    const comments = [
      { authorAgentId: 'novo', createdAt: '2026-01-02' },
      { authorAgentId: 'velho', createdAt: '2026-01-01' },
      { authorAgentId: 'apagado', createdAt: '2026-01-03', deletedAt: 'x' },
      { authorUserId: 'u', createdAt: '2026-01-04' },
    ];
    expect(returnAgent({ createdByAgentId: 'c', executionState: { returnAssignee: { agentId: 'p' } } }, comments)).toBe('p');
    expect(returnAgent({ createdByAgentId: 'c', executionState: null }, comments)).toBe('novo');
    expect(returnAgent({ createdByAgentId: 'c' }, [])).toBe('c');
    expect(returnAgent({}, [])).toBeUndefined();
  });

  it('lê cada revisão uma vez por pessoa, até quatro juntas, e tenta de novo a que falhou', async () => {
    let now = 0;
    const agents = new ReviewAgents(() => now);
    const paths: string[] = [];
    let open = 0;
    let most = 0;
    let down = true;
    const get = async (path: string) => {
      paths.push(path);
      most = Math.max(most, ++open);
      await new Promise((r) => setTimeout(r, 1));
      open--;
      if (down && path === '/issues/i3') throw new Error('fora');
      return path.includes('/comments') ? [{ authorAgentId: `a-${path.split('/')[2]}`, createdAt: '1' }] : {};
    };
    const list = () => [...Array.from({ length: 9 }, (_, i) => review(`i${i}`)), { ...review('q'), kind: 'question' as never }];
    const first = list();
    await agents.fill('ana', first, get);
    expect(first.map((e) => e.reviewer)).toEqual(['a-i0', 'a-i1', 'a-i2', undefined, 'a-i4', 'a-i5', 'a-i6', 'a-i7', 'a-i8', undefined]);
    expect(most).toBeLessThanOrEqual(4);
    down = false;
    paths.length = 0;
    const again = list();
    await agents.fill('ana', again, get);
    expect(paths).toEqual(['/issues/i3', '/issues/i3/comments?order=desc&limit=20']);
    expect(again[3].reviewer).toBe('a-i3');
    // Outra pessoa não aproveita a leitura feita com a chave da primeira; atividade nova e tempo pedem leitura.
    paths.length = 0;
    await agents.fill('bia', [review('i0')], get);
    await agents.fill('ana', [review('i0', 2)], get);
    now = 11 * 60_000;
    await agents.fill('ana', [review('i0')], get);
    expect(paths).toHaveLength(6);
  });

  it('traduz os motivos conhecidos e deixa os outros como vieram', () => {
    expect(reasonText('Blocks 3 tasks and needs human attention.')).toBe('Trava 3 tarefas e precisa de alguém.');
    expect(reasonText('Blocks 1 task; choose the next owner or action.')).toBe('Trava 1 tarefa e precisa de alguém.');
    expect(reasonText('Blocks 0 tasks and needs human attention.')).toBe('Está parada e precisa de alguém.');
    expect(reasonText('An agent decision is waiting for a board response.')).toBe('Um agente espera uma decisão.');
    expect(['Something new.', 'constructor'].map(reasonText)).toEqual(['Something new.', 'constructor']);
  });

  it('endereço completo de tarefa vira link interno, sem mexer no resto', () => {
    const base = 'https://paperclip.example.com/';
    expect(issueLinks('veja https://paperclip.example.com/ABC/issues/ABC-1.', base)).toBe('veja [ABC-1](/ABC/issues/ABC-1).');
    expect(issueLinks('[o plano](https://paperclip.example.com/ABC/issues/ABC-1#c2) e [x](/ABC/issues/ABC-2)', base)).toBe('[o plano](/ABC/issues/ABC-1) e [x](/ABC/issues/ABC-2)');
    expect(issueLinks('[https://paperclip.example.com/ABC/issues/ABC-1](https://paperclip.example.com/ABC/issues/ABC-1)', base)).toBe('[https://paperclip.example.com/ABC/issues/ABC-1](/ABC/issues/ABC-1)');
    expect(issueLinks('https://outro.example.com/ABC/issues/ABC-1', base)).toBe('https://outro.example.com/ABC/issues/ABC-1');
    expect(issueLinks('https://paperclip.example.com/ABC/issues/ABC-1', undefined)).toContain('https://');
  });
});
