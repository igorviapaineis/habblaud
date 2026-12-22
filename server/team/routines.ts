// Criar e editar rotina do Paperclip pela Agenda (specs/010-escritorio-decisao/): o que se aceita da página e o que se
// mostra a ela. Quem pode, a trava, o registro e as chamadas ficam em inbox.ts.
import { maskSecrets } from '../../shared/activity';
import { tr } from '../../shared/i18n';
import { readCron } from '../../shared/routine-cron';
import type { RoutineForm } from '../../shared/types';
import { opaque, text } from './actions';

type Rec = Record<string, unknown>;

const TITLE_MAX = 200;
/** Instruções maiores que isto não são editadas aqui (cortar perderia o resto). */
export const ROUTINE_TEXT_MAX = 20_000;

const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {});
const recs = (v: unknown): Rec[] => (Array.isArray(v) ? v.map(rec) : []);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

export interface RoutineInput {
  draft: string;
  base?: string;
  title?: string;
  text?: string;
  agentId?: string;
  active?: boolean;
  schedule?: { cronExpression: string; timezone: string };
}

function zone(v: unknown): string | undefined {
  const tz = text(v, 100);
  if (!tz) return undefined;
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
    return tz;
  } catch {
    return undefined;
  }
}

/**
 * O formulário mandado pela página, ou o motivo da recusa. Ao criar, tudo é obrigatório menos as instruções; ao editar,
 * só vem o que a pessoa mudou: o que falta fica como está no Paperclip.
 */
export function routineInput(body: Rec, creating: boolean): RoutineInput | string {
  const draft = text(body.draft, 100);
  if (!draft) return tr('pedido inválido');
  const out: RoutineInput = { draft };
  if (creating || body.title !== undefined) {
    out.title = text(body.title, TITLE_MAX);
    if (!out.title) return tr('dê um título à rotina (até {0} letras)', [TITLE_MAX]);
  }
  if (creating || body.agentId !== undefined) {
    out.agentId = text(body.agentId, 100);
    if (!out.agentId) return tr('escolha o agente da rotina');
  }
  if (body.text !== undefined) {
    if (typeof body.text !== 'string') return tr('pedido inválido');
    if (body.text.length > ROUTINE_TEXT_MAX) return tr('as instruções passam de {0} letras', [ROUTINE_TEXT_MAX]);
    out.text = body.text.trim();
  }
  if (creating || body.active !== undefined) {
    if (typeof body.active !== 'boolean') return tr('pedido inválido');
    out.active = body.active;
  }
  if (creating || body.schedule !== undefined) {
    const s = rec(body.schedule);
    const cronExpression = text(s.cron, 100);
    const timezone = zone(s.timezone);
    if (!cronExpression || !readCron(cronExpression) || !timezone) return tr('confira os dias e o horário');
    out.schedule = { cronExpression, timezone };
  }
  if (!creating) {
    out.base = text(body.base, 64);
    if (!out.base) return tr('pedido inválido');
  }
  return out;
}

/** Os horários ligados: com mais de um, o Paperclip desligaria os outros ao gravar um novo. */
export const liveSchedules = (routine: Rec): Rec[] => recs(routine.triggers).filter((t) => t.kind === 'schedule' && t.enabled !== false && t.archived !== true);

/** Horário que só muda no Paperclip: vários, ou uma repetição que o editor não sabe mostrar. */
export function scheduleLocked(routine: Rec): boolean {
  const live = liveSchedules(routine);
  return live.length > 1 || live.some((t) => !readCron(str(t.cronExpression)));
}

/** A mudança gravaria por cima de um trecho que a página não mostra inteiro? */
export function hidden(input: RoutineInput, routine: Rec): boolean {
  const form = routineForm(routine, undefined, undefined);
  return (input.text !== undefined && !!form.textLocked) || (input.title !== undefined && !!form.titleLocked);
}

/** A versão lida, sem mandar o id do Paperclip à página. */
export const revision = (routine: Rec): string => opaque(`revision|${str(routine.latestRevisionId) ?? ''}`);

/** A rotina como o editor a mostra. Texto com segredo escondido ou grande demais não é editável: salvar o estragaria. */
export function routineForm(routine: Rec, agentId: string | undefined, agent: string | undefined): RoutineForm {
  const raw = typeof routine.description === 'string' ? routine.description : '';
  const safe = maskSecrets(raw);
  const locked = safe !== raw || raw.length > ROUTINE_TEXT_MAX;
  const name = str(routine.title) ?? '';
  return {
    base: revision(routine),
    title: maskSecrets(name),
    ...(maskSecrets(name) !== name ? { titleLocked: true as const } : {}),
    text: safe.length > ROUTINE_TEXT_MAX ? `${safe.slice(0, ROUTINE_TEXT_MAX)}…` : safe,
    ...(locked ? { textLocked: true as const } : {}),
    ...(agentId ? { agentId } : {}),
    ...(agent ? { agent } : {}),
    active: routine.status === 'active',
    schedules: liveSchedules(routine).map((t) => ({ cron: str(t.cronExpression) ?? '', ...(str(t.timezone) ? { timezone: str(t.timezone) } : {}) })),
  };
}

/** O que o `PATCH` leva: só o que veio da página, sobre a versão que acabou de ser lida. */
export function routinePatch(input: RoutineInput, routine: Rec, assigneeAgentId: string | undefined): Rec {
  return {
    ...(str(routine.latestRevisionId) ? { baseRevisionId: routine.latestRevisionId } : {}),
    ...(input.title !== undefined ? { title: input.title } : {}),
    ...(input.text !== undefined ? { description: input.text || null } : {}),
    ...(assigneeAgentId ? { assigneeAgentId } : {}),
    ...(input.active !== undefined ? { status: input.active ? 'active' : 'paused' } : {}),
    ...(input.schedule ? { schedule: input.schedule } : {}),
  };
}
