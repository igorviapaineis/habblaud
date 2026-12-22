import { describe, expect, it } from 'vitest';
import type { AgentInfo } from '../../../shared/types';
import { nextRun } from './agenda-calendar';
import { changes, dayText, operated, type Draft } from './routine-editor';

const TZ = 'America/Sao_Paulo';
const draft: Draft = { title: 'Resumo', text: 'faça', agentId: 'paperclip:a1', active: true, cron: '0 8 * * 1-5' };

describe('editor de rotina', () => {
  it('ao criar manda tudo; ao editar, só o que mudou', () => {
    expect(changes(null, draft, TZ)).toEqual({ title: 'Resumo', text: 'faça', agentId: 'paperclip:a1', active: true, schedule: { cron: '0 8 * * 1-5', timezone: TZ } });
    expect(changes(draft, draft, TZ)).toEqual({});
    expect(changes(draft, { ...draft, text: '' }, TZ)).toEqual({ text: '' });
    expect(changes(draft, { ...draft, cron: '0 9 * * *' }, TZ)).toEqual({ schedule: { cron: '0 9 * * *', timezone: TZ } });
    // Horário que não se muda aqui (vários, ou formato desconhecido): nunca vai.
    expect(changes({ ...draft, cron: null }, { ...draft, cron: null, active: false }, TZ)).toEqual({ active: false });
  });

  it('só oferece agentes que a pessoa opera, da mesma conta ao editar', () => {
    const a = (id: string, name: string, account: string, team = true) => ({ id, name, account, ...(team ? { team: { role: 'operator', paused: false, running: false } } : {}) }) as unknown as AgentInfo;
    const list = [a('paperclip:2', 'Bia', 'c1'), a('paperclip:1', 'Ada', 'c2'), a('paperclip:3', 'Caio', 'c1', false), a('person:9', 'Dona', 'c1')];
    expect(operated(list).map((x) => x.name)).toEqual(['Ada', 'Bia']);
    expect(operated(list, 'c1').map((x) => x.name)).toEqual(['Bia']);
  });

  it('prévia: hoje e amanhã pelo nome, o resto pelo dia da semana', () => {
    const now = new Date(2026, 11, 22, 16, 50).getTime();
    const text = (day: number) => dayText(new Date(2026, 11, day, 8).getTime(), now).split(', ')[0];
    expect([text(22), text(23)]).toEqual(['hoje', 'amanhã']);
    expect(text(25)).toBe(new Date(2026, 11, 25).toLocaleDateString(undefined, { weekday: 'long' }));
  });

  it('prévia: a próxima execução no fuso da rotina', () => {
    const at = (s: string) => Date.parse(s);
    // 22/12/2026 é terça; 16h50 em São Paulo.
    const now = at('2026-12-22T19:50:00Z');
    expect(nextRun('0 8 * * 1,3,5', TZ, now)).toBe(at('2026-12-23T11:00:00Z'));
    expect(nextRun('52 16 * * *', TZ, now)).toBe(at('2026-12-22T19:52:00Z'));
    expect(nextRun('50 16 * * *', TZ, now)).toBe(at('2026-12-23T19:50:00Z'));
    expect(nextRun('0 7 31 * *', TZ, at('2027-02-01T12:00:00Z'))).toBe(at('2027-03-31T10:00:00Z'));
    expect(nextRun('x', TZ, now)).toBeUndefined();
  });
});
