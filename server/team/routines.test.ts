import type { IncomingMessage } from 'node:http';
import { Readable } from 'node:stream';
import { describe, expect, it } from 'vitest';
import type { AgendaList, BoardView, RoutineForm } from '../../shared/types';
import { parseAcl, roleIn, seesAgent } from './acl';
import type { AuditEntry } from './audit';
import { TeamInbox, teamRoute } from './inbox';
import { routineInput } from './routines';

const ORIGIN = 'https://office.example.com';
const TZ = 'America/Sao_Paulo';
type Rec = Record<string, unknown>;

/** Um Paperclip em memória com o que as rotinas usam: criar, ler, gravar sobre a versão certa e um horário só. */
function setup() {
  const acl = parseAcl(
    JSON.stringify({
      users: {
        'dona@example.com': { accounts: { c1: 'admin' }, paperclipKey: '/keys/dona' },
        'ana@example.com': { accounts: { c1: 'operator' }, paperclipKey: '/keys/ana' },
        'vera@example.com': { accounts: { c1: 'viewer' }, paperclipKey: '/keys/vera' },
        'rui@example.com': { accounts: { c1: 'admin' }, paperclipKey: '/keys/rui', agents: ['Ada'] },
        'lia@example.com': { accounts: { c1: 'operator' }, paperclipKey: '/keys/lia', agents: ['Ada'] },
        'sem@example.com': { accounts: { c1: 'operator' } },
      },
    }),
  )!;
  const s = {
    acl,
    routines: [
      { id: 'r1', companyId: 'co', title: 'semanal', description: 'faça', status: 'active', assigneeAgentId: 'a1', latestRevisionId: 'v1', triggers: [{ id: 't1', kind: 'schedule', enabled: true, cronExpression: '30 9 * * 1', timezone: TZ }] },
      { id: 'r2', companyId: 'co', title: 'do Bob', description: 'chave sk-ant-api03-abcdefghijklmnopqrstuvwxyz0123456789', status: 'active', assigneeAgentId: 'a2', latestRevisionId: 'v1', triggers: [
        { id: 't2', kind: 'schedule', enabled: true, cronExpression: '0 8 * * *', timezone: TZ },
        { id: 't3', kind: 'schedule', enabled: true, cronExpression: '0 18 * * *', timezone: TZ },
      ] },
    ] as Rec[],
    calls: [] as { key: string; method: string; path: string; body?: Rec }[],
    audit: [] as AuditEntry[],
    auditDown: false,
    /** O que acontece no próximo POST/PATCH antes da resposta. */
    fail: undefined as undefined | ((method: string) => { status: number; data?: unknown } | 'lost' | undefined),
    onGet: undefined as undefined | ((path: string) => void),
    down: new Set<string>(),
    issues: [] as Rec[],
    goals: [] as Rec[],
  };
  let n = 0;
  const agents: Record<string, { name: string; companyId: string }> = { a1: { name: 'Ada', companyId: 'co' }, a2: { name: 'Bob', companyId: 'co' }, a3: { name: 'Cleo', companyId: 'outra' } };
  const inbox = new TeamInbox({
    source: {
      companies: () => [{ companyId: 'co', account: 'c1' }, { companyId: 'outra', account: 'c1' }],
      agentName: (id) => agents[id]?.name,
      target: (office) => {
        if (office === 'paperclip:pessoa') return { companyId: 'co', agentId: '', account: 'c1', name: 'Pessoa' };
        const id = office.replace('paperclip:', '');
        return agents[id] ? { companyId: agents[id].companyId, agentId: id, account: 'c1', name: agents[id].name } : undefined;
      },
    },
    paperclip: (file) => {
      const key = file.split('/').pop()!;
      const call = async (method: string, path: string, body?: unknown) => {
        s.calls.push({ key, method, path, ...(body ? { body: body as Rec } : {}) });
        const ok = (data: unknown, status = 200) => ({ status, data: structuredClone(data) });
        if (path === '/cli-auth/me') return ok({ user: { id: `u-${key}` }, companyIds: ['co', 'outra'] });
        if (method === 'GET') {
          s.onGet?.(path);
          for (const d of s.down) if (path.includes(d)) return { status: 503, data: {} };
          if (path.endsWith('/goals')) return ok(path.includes('/co/') ? [{ title: 'crescer', status: 'active', level: 'company', ownerAgentId: 'a2' }, ...s.goals] : []);
          if (path.includes('/issues?')) return ok(path.includes('/co/') ? s.issues.filter((i) => new RegExp(`status=[a-z_,]*${String(i.status)}`).test(path)) : []);
          if (path.endsWith('/routines')) return ok(s.routines.filter((r) => path.includes(`/${String(r.companyId)}/`)));
          const r = s.routines.find((x) => path === `/routines/${String(x.id)}`);
          return r ? ok(r) : { status: 404, data: {} };
        }
        const f = s.fail?.(method);
        if (f && f !== 'lost') return { status: f.status, data: f.data };
        let out: Rec;
        if (method === 'POST') {
          out = { id: `novo${++n}`, companyId: 'co', createdByUserId: `u-${key}`, latestRevisionId: 'v1', triggers: [], ...(body as Rec) };
          s.routines.push(out);
        } else {
          const r = s.routines.find((x) => path === `/routines/${String(x.id)}`)!;
          const { schedule, baseRevisionId, ...rest } = body as Rec;
          if (baseRevisionId && baseRevisionId !== r.latestRevisionId) return { status: 409, data: {} };
          Object.assign(r, rest, { latestRevisionId: `v${++n + 1}` });
          if (schedule) r.triggers = [{ id: 'tn', kind: 'schedule', enabled: true, ...(schedule as Rec) }];
          out = r;
        }
        if (f === 'lost') throw new Error('timeout');
        return ok(out, method === 'POST' ? 201 : 200);
      };
      return { call, files: { download: async () => ({ status: 404 }), upload: async () => ({ status: 500 }) }, key };
    },
    acl: {
      accountsOf: (e) => s.acl.users.get(e),
      roleOf: (e, a, name) => roleIn(s.acl, e, a, name),
      keyFile: (e) => s.acl.keys.get(e),
      seesAgent: (e, name) => seesAgent(s.acl, e, name),
      isAdmin: (e) => [...(s.acl.roles.get(e)?.values() ?? [])].includes('admin'),
    },
    audit: (e) => (s.auditDown ? false : s.audit.push(e) > 0),
    origin: ORIGIN,
    people: async () => ({ list: [{ userId: 'u-carla', name: 'Carla' }], failed: 0 }),
  });
  const save = (email: string, body: unknown, ref?: string, origin = ORIGIN) => {
    const req = Object.assign(Readable.from([Buffer.from(JSON.stringify(body))]), { headers: { 'content-type': 'application/json', origin } }) as unknown as IncomingMessage;
    return inbox.saveRoutine(req, email, ref);
  };
  const refOf = async (email: string, title: string) => ((await inbox.agenda(email)).body as AgendaList).items.find((i) => i.title === title)!.routine;
  const open = async (email: string, title: string) => {
    const ref = await refOf(email, title);
    return { ref, form: (await inbox.routine(email, ref)).body as RoutineForm };
  };
  const writes = () => s.calls.filter((c) => c.method !== 'GET');
  return { s, inbox, save, open, refOf, writes };
}

const NEW = { draft: 'd1', title: 'Resumo', text: 'Junte as vendas.', agentId: 'paperclip:a1', active: true, schedule: { cron: '0 8 * * 1-5', timezone: TZ } };

describe('criar rotina', () => {
  it('cria pausada e só depois grava o horário e ativa, com a chave da pessoa', async () => {
    const t = setup();
    expect((await t.save('ana@example.com', NEW)).status).toBe(200);
    expect(t.writes()).toEqual([
      { key: 'ana', method: 'POST', path: '/companies/co/routines', body: { title: 'Resumo', description: 'Junte as vendas.', assigneeAgentId: 'a1', status: 'paused' } },
      { key: 'ana', method: 'PATCH', path: '/routines/novo1', body: { baseRevisionId: 'v1', title: 'Resumo', description: 'Junte as vendas.', assigneeAgentId: 'a1', status: 'active', schedule: { cronExpression: '0 8 * * 1-5', timezone: TZ } } },
    ]);
    expect(t.s.audit.map((e) => [e.kind, e.result])).toEqual([['agenda-create', 'attempt'], ['agenda-create', 'ok']]);
    // O texto digitado não vai ao registro.
    expect(JSON.stringify(t.s.audit)).not.toContain('vendas');
  });

  it('se o horário falhar, a rotina fica pausada à vista e salvar de novo termina a mesma', async () => {
    const t = setup();
    t.s.fail = (m) => (m === 'PATCH' ? { status: 500 } : undefined);
    const r = await t.save('ana@example.com', NEW);
    expect(r.status).toBe(502);
    expect(((await t.inbox.agenda('ana@example.com')).body as AgendaList).items.find((i) => i.title === 'Resumo')).toMatchObject({ paused: true, canRun: true });
    t.s.fail = undefined;
    // O que mudou no formulário entre os envios também vale.
    expect((await t.save('ana@example.com', { ...NEW, title: 'Resumo novo' })).status).toBe(200);
    expect(t.writes().filter((w) => w.method === 'POST')).toHaveLength(1);
    expect(t.s.routines.at(-1)).toMatchObject({ id: 'novo1', title: 'Resumo novo', status: 'active' });
  });

  it('resposta perdida na criação ou na gravação não gera duas rotinas', async () => {
    for (const lost of ['POST', 'PATCH']) {
      const t = setup();
      t.s.fail = (m) => (m === lost ? 'lost' : undefined);
      expect((await t.save('ana@example.com', NEW)).status).toBe(502);
      t.s.fail = undefined;
      expect((await t.save('ana@example.com', NEW)).status).toBe(200);
      expect(t.writes().filter((w) => w.method === 'POST')).toHaveLength(1);
      expect(t.s.routines.filter((r) => r.title === 'Resumo')).toHaveLength(1);
      // Reenviado depois de dar certo: a mesma rotina.
      expect((await t.save('ana@example.com', NEW)).status).toBe(200);
      expect(t.s.routines.filter((r) => r.title === 'Resumo')).toHaveLength(1);
    }
  });

  it('não adota a rotina igual que outra pessoa criou enquanto a resposta se perdia', async () => {
    const t = setup();
    t.s.fail = (m) => (m === 'POST' ? { status: 500 } : undefined);
    await t.save('ana@example.com', NEW);
    t.s.fail = undefined;
    t.s.routines.push({ id: 'alheia', companyId: 'co', title: 'Resumo', status: 'paused', createdByUserId: 'u-dona', assigneeAgentId: 'a1', latestRevisionId: 'v1', triggers: [] });
    expect((await t.save('ana@example.com', NEW)).status).toBe(200);
    expect(t.s.routines.find((r) => r.id === 'alheia')).toMatchObject({ status: 'paused', triggers: [] });
  });

  it('dois envios ao mesmo tempo criam uma só', async () => {
    const t = setup();
    const r = await Promise.all([t.save('ana@example.com', NEW), t.save('ana@example.com', NEW)]);
    expect(r.map((x) => x.status).sort()).toEqual([200, 409]);
    expect(t.writes().filter((w) => w.method === 'POST')).toHaveLength(1);
  });

  it('recusa sem gravar: papel, agente que não vê, pessoa, sem chave, origem e registro fora do ar', async () => {
    const t = setup();
    expect((await t.save('vera@example.com', NEW)).status).toBe(403);
    expect((await t.save('lia@example.com', { ...NEW, agentId: 'paperclip:a2' })).status).toBe(404);
    expect((await t.save('ana@example.com', { ...NEW, agentId: 'paperclip:nada' })).status).toBe(404);
    expect((await t.save('ana@example.com', { ...NEW, agentId: 'paperclip:pessoa' })).status).toBe(404);
    expect((await t.save('sem@example.com', NEW)).status).toBe(403);
    expect((await t.save('fora@example.com', NEW)).status).toBe(403);
    expect((await t.save('ana@example.com', NEW, undefined, 'https://outro.example.com')).status).toBe(403);
    t.s.auditDown = true;
    expect((await t.save('ana@example.com', NEW)).status).toBe(503);
    expect(t.writes()).toEqual([]);
  });

  it('rebaixada entre as duas chamadas: a segunda não sai', async () => {
    const t = setup();
    t.s.onGet = (path) => {
      if (path === '/routines/novo1') t.s.acl = parseAcl(JSON.stringify({ users: { 'ana@example.com': { accounts: { c1: 'viewer' }, paperclipKey: '/keys/ana' } } }))!;
    };
    expect((await t.save('ana@example.com', NEW)).status).toBe(409);
    expect(t.writes().map((w) => w.method)).toEqual(['POST']);
  });
});

describe('editar rotina', () => {
  it('manda só o que mudou, sobre a versão lida', async () => {
    const t = setup();
    const { ref, form } = await t.open('ana@example.com', 'semanal');
    expect(form).toEqual({ base: expect.stringMatching(/^[0-9a-f]{16}$/), title: 'semanal', text: 'faça', agentId: 'paperclip:a1', agent: 'Ada', active: true, schedules: [{ cron: '30 9 * * 1', timezone: TZ }] });
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, title: 'semanal 2' }, ref)).status).toBe(200);
    expect(t.writes()).toEqual([{ key: 'ana', method: 'PATCH', path: '/routines/r1', body: { baseRevisionId: 'v1', title: 'semanal 2' } }]);
    expect(t.s.audit.map((e) => [e.kind, e.result, e.target])).toEqual([['agenda-edit', 'attempt', 'r1'], ['agenda-edit', 'ok', 'r1']]);
  });

  it('recusa a versão que outra pessoa já mudou, antes e durante a gravação', async () => {
    const t = setup();
    const { ref, form } = await t.open('ana@example.com', 'semanal');
    t.s.fail = (m) => (m === 'PATCH' ? { status: 409 } : undefined);
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, title: 'x' }, ref)).status).toBe(409);
    t.s.fail = undefined;
    t.s.routines[0].latestRevisionId = 'v9';
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, title: 'x' }, ref)).status).toBe(409);
    expect(t.s.routines[0].title).toBe('semanal');
  });

  it('com vários horários, muda o resto e recusa o horário', async () => {
    const t = setup();
    const { ref, form } = await t.open('ana@example.com', 'do Bob');
    expect(form.schedules).toHaveLength(2);
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, schedule: NEW.schedule }, ref)).status).toBe(409);
    expect(t.writes()).toEqual([]);
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, active: false }, ref)).status).toBe(200);
    expect(t.s.routines[1]).toMatchObject({ status: 'paused', triggers: [{ id: 't2' }, { id: 't3' }] });
  });

  it('repetição que o editor não sabe mostrar nunca é trocada', async () => {
    const t = setup();
    t.s.routines[0].triggers = [{ id: 't1', kind: 'schedule', enabled: true, cronExpression: '*/15 * * * *', timezone: TZ }];
    const { ref, form } = await t.open('ana@example.com', 'semanal');
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, schedule: NEW.schedule }, ref)).status).toBe(409);
    expect(t.writes()).toEqual([]);
  });

  it('texto ou título com segredo escondido não é editável, nem por quem ignora a página', async () => {
    const t = setup();
    const { ref, form } = await t.open('ana@example.com', 'do Bob');
    expect(form.textLocked).toBe(true);
    expect(form.text).not.toContain('abcdefghijklmnop');
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, text: form.text }, ref)).status).toBe(409);
    t.s.routines[0].title = String(t.s.routines[1].description);
    const other = (await t.inbox.agenda('ana@example.com')).body as AgendaList;
    const masked = other.items.find((i) => i.title !== 'do Bob')!.routine;
    const { base, titleLocked } = (await t.inbox.routine('ana@example.com', masked)).body as RoutineForm;
    expect(titleLocked).toBe(true);
    expect((await t.save('ana@example.com', { draft: 'e1', base, title: 'novo' }, masked)).status).toBe(409);
    expect((await t.save('ana@example.com', { draft: 'e1', base, active: false }, masked)).status).toBe(200);
    expect(t.writes()).toHaveLength(1);
  });

  it('papel nos dois agentes, e nunca para outra empresa', async () => {
    const t = setup();
    const { ref, form } = await t.open('lia@example.com', 'semanal');
    expect((await t.save('lia@example.com', { draft: 'e1', base: form.base, agentId: 'paperclip:a2' }, ref)).status).toBe(404);
    expect((await t.save('ana@example.com', { draft: 'e1', base: form.base, agentId: 'paperclip:a3' }, ref)).status).toBe(404);
    const bob = await t.refOf('ana@example.com', 'do Bob');
    expect((await t.inbox.routine('lia@example.com', bob)).status).toBe(404);
    expect((await t.save('lia@example.com', { draft: 'e1', base: 'x', title: 'x' }, bob)).status).toBe(404);
    expect((await t.inbox.routine('vera@example.com', bob)).status).toBe(403);
    expect((await t.save('vera@example.com', { draft: 'e1', base: 'x', title: 'x' }, bob)).status).toBe(403);
    expect(t.writes()).toEqual([]);
  });
});

describe('o que se aceita do formulário', () => {
  it('só horário fixo, fuso que existe e tamanhos dentro do limite', () => {
    const ok = (over: Rec) => typeof routineInput({ ...NEW, ...over }, true) !== 'string';
    expect(ok({})).toBe(true);
    for (const over of [{ title: ' ' }, { title: 'x'.repeat(201) }, { agentId: undefined }, { active: 'sim' }, { text: 'x'.repeat(20_001) }, { text: 3 }, { draft: '' }]) expect(ok(over)).toBe(false);
    for (const cron of ['* * * * *', '*/5 * * * *', '0 8 * * 1-3', 'x']) expect(ok({ schedule: { cron, timezone: TZ } })).toBe(false);
    expect(ok({ schedule: { cron: '0 8 * * *', timezone: 'Lua/Mar' } })).toBe(false);
    expect(ok({ schedule: { cron: '0 8 * * *' } })).toBe(false);
    // Ao editar, a versão lida é obrigatória e o que não veio não entra.
    expect(typeof routineInput({ draft: 'd', title: 'x' }, false)).toBe('string');
    expect(routineInput({ draft: 'd', base: 'b', text: '' }, false)).toEqual({ draft: 'd', base: 'b', text: '' });
  });

  it('rotas', () => {
    expect(teamRoute('/api/team/agenda/0123456789abcdef')).toEqual({ agenda: true, routine: '0123456789abcdef' });
    expect(teamRoute('/api/team/board')).toEqual({ board: true });
    expect(teamRoute('/api/team/board/x')).toBeUndefined();
  });
});

describe('mural', () => {
  it('só quem administra vê, com a própria chave e sem custo', async () => {
    const t = setup();
    t.s.issues = [
      { status: 'todo', title: 'a' },
      { status: 'blocked', title: 'parada', assigneeAgentId: 'a1', updatedAt: '2026-01-01T00:00:00.000Z' },
      { status: 'blocked', title: 'com pessoa', assigneeUserId: 'u-carla', updatedAt: '2026-01-02T00:00:00.000Z' },
    ];
    expect((await t.inbox.board('ana@example.com')).status).toBe(403);
    expect(t.s.calls).toEqual([]);
    const v = (await t.inbox.board('dona@example.com')).body as BoardView;
    expect(v.goals?.active).toEqual([{ title: 'crescer', level: 'company' }]);
    expect(v.open).toEqual({ in_progress: 0, in_review: 0, todo: 1 });
    expect(v.blocked?.list.map((b) => [b.title, b.who, b.agentId])).toEqual([['parada', 'Ada', 'paperclip:a1'], ['com pessoa', 'Carla', undefined]]);
    expect(new Set(t.s.calls.map((c) => c.key))).toEqual(new Set(['dona']));
    expect(t.s.calls.some((c) => /dashboard|cost|budget/.test(c.path))).toBe(false);
  });

  it('quem tem a lista de agentes não vê nem conta as tarefas dos outros', async () => {
    const t = setup();
    t.s.issues = [
      { status: 'todo', title: 'da Ada', assigneeAgentId: 'a1' },
      { status: 'todo', title: 'do Bob', assigneeAgentId: 'a2' },
      { status: 'blocked', title: 'do Bob', assigneeAgentId: 'a2', updatedAt: '2026-01-01T00:00:00.000Z' },
      { status: 'blocked', title: 'pedida por mim ao Bob', assigneeAgentId: 'a2', createdByUserId: 'u-rui', updatedAt: '2026-01-02T00:00:00.000Z' },
      { status: 'blocked', title: 'da Carla', assigneeUserId: 'u-carla', updatedAt: '2026-01-03T00:00:00.000Z' },
    ];
    t.s.goals = [{ title: 'meta do Bob', status: 'active', level: 'agent', ownerAgentId: 'a2' }];
    const v = (await t.inbox.board('rui@example.com')).body as BoardView;
    expect(v.goals?.active.map((g) => g.title)).toEqual(['crescer']);
    expect(v.open?.todo).toBe(1);
    expect(v.blocked?.list.map((b) => b.title)).toEqual(['pedida por mim ao Bob', 'da Carla']);
    expect(((await t.inbox.board('dona@example.com')).body as BoardView).open?.todo).toBe(2);
  });

  it('cada parte falha sozinha', async () => {
    const t = setup();
    t.s.down.add('/goals');
    const v = (await t.inbox.board('dona@example.com')).body as BoardView;
    expect(v.goals).toBeUndefined();
    expect(v.open).toEqual({ in_progress: 0, in_review: 0, todo: 0 });
  });

  it('rebaixada durante a leitura, nada sai', async () => {
    const t = setup();
    t.s.onGet = () => {
      t.s.acl = parseAcl(JSON.stringify({ users: { 'dona@example.com': { accounts: { c1: 'operator' }, paperclipKey: '/keys/dona' } } }))!;
    };
    expect((await t.inbox.board('dona@example.com')).status).toBe(403);
  });
});
