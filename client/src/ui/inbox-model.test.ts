import { describe, expect, it } from 'vitest';
import { answerOf, commentHint, inlineSpans, kindLabel, markdownBlocks } from './inbox-model';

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

  it('lê o markdown simples e deixa o resto como texto', () => {
    expect(inlineSpans('a **b** `c` [d](https://x.io/y) *e*').map((s) => s.kind)).toEqual(['text', 'bold', 'text', 'code', 'text', 'link', 'text', 'italic']);
    expect(inlineSpans('[x](javascript:alert(1))')).toEqual([{ kind: 'text', text: '[x](javascript:alert(1))' }]);
    const blocks = markdownBlocks('# T\n\n1. um\n2. dois\n\n- a\n- b\n\nfim\nlinha');
    expect(blocks.map((b) => b.kind)).toEqual(['h', 'ol', 'ul', 'p']);
    expect(blocks[1]).toMatchObject({ items: [expect.anything(), expect.anything()] });
  });

  it('liga endereços soltos sem a pontuação da frase', () => {
    expect(inlineSpans('veja https://x.io/a?b=1. e (https://y.io/c), ok')).toEqual([
      { kind: 'text', text: 'veja ' },
      { kind: 'link', text: 'https://x.io/a?b=1', href: 'https://x.io/a?b=1' },
      { kind: 'text', text: '. e (' },
      { kind: 'link', text: 'https://y.io/c', href: 'https://y.io/c' },
      { kind: 'text', text: '), ok' },
    ]);
    expect(inlineSpans('[d](https://x.io/y)')).toEqual([{ kind: 'link', text: 'd', href: 'https://x.io/y' }]);
    expect(inlineSpans('`https://x.io` ftp://z.io')).toEqual([{ kind: 'code', text: 'https://x.io' }, { kind: 'text', text: ' ftp://z.io' }]);
  });

  it('lista numerada que recomeça depois de um parágrafo segue o número', () => {
    const blocks = markdownBlocks('1. um\n2. dois\n\nmeio\n\n3. três');
    expect(blocks[0]).not.toHaveProperty('start');
    expect(blocks[2]).toMatchObject({ kind: 'ol', start: 3 });
  });
});
