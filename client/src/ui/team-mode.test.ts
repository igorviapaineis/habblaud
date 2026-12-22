import { describe, expect, it } from 'vitest';
import { closesCard, isPerson, teamCounters } from './team-mode';

describe('modo equipe', () => {
  const base = { rooms: 2, agents: 3, working: 2, subagents: 0, waiting: 1, shells: 0 };

  it('tira as pessoas de agentes e trabalhando e conta as pendências', () => {
    const agents = [
      { id: 'paperclip:a', status: 'working' as const },
      { id: 'person:u1', status: 'working' as const },
      { id: 'person:u2', status: 'offline' as const },
    ];
    expect(teamCounters(base, agents)).toEqual({ ...base, agents: 2, working: 1 });
  });

  it('fecha a ficha quando a janela abre, e só quando abre', () => {
    const el = new EventTarget();
    let closed = 0;
    closesCard(el, () => closed++);
    const toggle = (newState: string) => el.dispatchEvent(Object.assign(new Event('beforetoggle'), { newState }));
    toggle('open');
    expect(closed).toBe(1);
    toggle('closed');
    expect(closed).toBe(1);
  });

  it('reconhece a pessoa pelo id', () => {
    expect(isPerson({ id: 'person:u1' })).toBe(true);
    expect(isPerson({ id: 'paperclip:a' })).toBe(false);
  });
});
