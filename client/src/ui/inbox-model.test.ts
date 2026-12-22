import { describe, expect, it } from 'vitest';
import type { InboxItem } from '../../../shared/types';
import { agentsOf, answerOf, callsOf, commentHint, following, issueCode, issueLabel, kindLabel, ofAgent } from './inbox-model';

const item = (ref: string, agent?: string, kind: InboxItem['kind'] = 'review'): InboxItem => ({ ref, kind, title: ref, account: 'c1', ...(agent ? { agent } : {}) });

describe('pendências na página', () => {
  it('diz o que o comentário provoca e cala quando não dá para comentar', () => {
    expect(new Set(['reopens', 'wakes', 'silent'].map((e) => commentHint(e as 'wakes'))).size).toBe(3);
    expect(commentHint(undefined)).toBe('');
    expect(kindLabel('other')).toBeTruthy();
    expect([kindLabel('held', 'Carla'), kindLabel('asked', 'Carla')]).toEqual(['Com Carla', 'Carla pediu']);
  });

  it('monta a resposta só com o texto preenchido', () => {
    const q = { id: 'q', prompt: 'p', multi: false, required: true, allowOther: true, options: [] };
    expect(answerOf(q, ['a'], '  ')).toEqual({ questionId: 'q', optionIds: ['a'] });
    expect(answerOf(q, [], ' outra ')).toEqual({ questionId: 'q', optionIds: [], otherText: 'outra' });
  });

  it('filtra por agente, conta cada um e deixa as sem agente por último', () => {
    const items = [item('1', 'Zé'), item('2'), item('3', 'Ada'), item('4', 'Zé'), item('5', undefined, 'sent')];
    expect(agentsOf(items)).toEqual([{ agent: 'Ada', count: 1 }, { agent: 'Zé', count: 2 }, { agent: '', count: 2 }]);
    expect(ofAgent(items, 'Zé').map((i) => i.ref)).toEqual(['1', '4']);
    expect(ofAgent(items, '').map((i) => i.ref)).toEqual(['2', '5']);
    expect(ofAgent(items, null)).toHaveLength(5);
  });

  it('conta quem espera pela pessoa por agente do escritório, sem o que ela pediu a outras', () => {
    const at = (ref: string, agentId?: string, kind: InboxItem['kind'] = 'review') => ({ ...item(ref, 'Ada', kind), ...(agentId ? { agentId } : {}) });
    expect([...callsOf([at('1', 'paperclip:a1'), at('2', 'paperclip:a1', 'question'), at('3'), at('4', 'paperclip:a2', 'sent')])]).toEqual([['paperclip:a1', 2]]);
  });

  it('a próxima segue a fila do filtro, sem o que a pessoa pediu a outras; na última não há próxima', () => {
    const items = [item('1', 'Zé'), item('2'), item('3', 'Zé'), item('4', undefined, 'sent')];
    expect(following(items, '1').map((i) => i.ref)).toEqual(['2', '3']);
    expect(following(ofAgent(items, 'Zé'), '1').map((i) => i.ref)).toEqual(['3']);
    expect(following(items, '3')).toEqual([]);
    expect(following(items, 'sumiu')).toEqual([]);
  });

  it('acha o código só em link interno de tarefa', () => {
    expect(issueCode('/ABC/issues/ABC-12')).toBe('ABC-12');
    expect(issueCode('/abc/issues/abc-12#comentario')).toBe('ABC-12');
    expect(['/ABC/agents/ada', 'https://x.io/ABC/issues/ABC-12', '//x.io/issues/ABC-1', '/ABC/issues/ABC-12x'].map(issueCode)).toEqual([undefined, undefined, undefined, undefined]);
    expect(issueLabel({ text: 'Preços', href: '/ABC/issues/ABC-12' })).toBe('Preços (ABC-12)');
    expect(issueLabel({ text: 'abc-12', href: '/ABC/issues/ABC-12' })).toBe('ABC-12');
    expect(issueLabel({ text: 'site', href: 'https://x.io' })).toBeUndefined();
  });
});
