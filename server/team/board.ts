// O mural da empresa (specs/010-escritorio-decisao/): metas, tarefas por situação e o que está travado. Quem pode ver
// (só quem administra a conta) é decidido em inbox.ts. O resumo pronto do Paperclip (`/dashboard`) não é lido: ele traz
// custo e orçamento, que ficam lá.
import { maskSecrets } from '../../shared/activity';
import type { BoardView } from '../../shared/types';

type Rec = Record<string, unknown>;
type Goal = NonNullable<BoardView['goals']>['active'][number];

const DAY = 24 * 60 * 60_000;
/** Tarefas lidas por situação; acima disto a página mostra "300+". */
export const BOARD_READ = 300;
const DONE_DAYS = 7;
const GOALS_SHOWN = 12;
const STUCK_SHOWN = 8;
const LEVELS: readonly Goal['level'][] = ['company', 'team', 'agent', 'task'];

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const title = (v: unknown): string => {
  const t = maskSecrets(str(v) ?? '');
  return t.length > 200 ? `${t.slice(0, 200)}…` : t;
};

/** Os pedidos do mural numa empresa, um por parte: a que falhar não derruba as outras. */
export function boardPaths(companyId: string, now: number): { goals: string; open: string; blocked: string; done: string } {
  const base = `/companies/${encodeURIComponent(companyId)}`;
  const list = `${base}/issues?view=index&limit=${BOARD_READ}&sortField=updated`;
  return {
    goals: `${base}/goals`,
    open: `${list}&sortDir=desc&status=in_progress,in_review,todo`,
    // As paradas há mais tempo primeiro: se houver mais do que se lê, ficam de fora as mais novas.
    blocked: `${list}&sortDir=asc&status=blocked`,
    done: `${list}&sortDir=desc&status=done&updatedSince=${encodeURIComponent(new Date(now - DONE_DAYS * DAY).toISOString())}`,
  };
}

/** O que foi lido de todas as empresas; `undefined` numa parte = alguma leitura dela falhou. */
export interface BoardRead {
  goals?: readonly Rec[];
  open?: readonly Rec[];
  blocked?: readonly Rec[];
  done?: readonly Rec[];
  /** Alguma empresa chegou ao limite de leitura desta parte. */
  more: ReadonlySet<string>;
}

/** Montado campo a campo: nada além do que o mural mostra sai do servidor. */
export function boardView(read: BoardRead, now: number, who: (raw: Rec) => { name?: string; agentId?: string }): BoardView {
  const count = (list: readonly Rec[], status: string) => list.filter((r) => r.status === status).length;
  const more = (part: string) => (read.more.has(part) ? { more: true as const } : {});
  const view: BoardView = { linked: true, at: now };
  if (read.goals) {
    const active = read.goals.filter((g) => g.status === 'active').map((g): Goal => ({ title: title(g.title), level: LEVELS.find((l) => l === g.level) ?? 'task' }));
    // As da empresa antes das de equipe; dentro de cada nível, na ordem do Paperclip.
    active.sort((a, b) => LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level));
    view.goals = { active: active.slice(0, GOALS_SHOWN), total: active.length, planned: count(read.goals, 'planned') };
  }
  if (read.open) view.open = { in_progress: count(read.open, 'in_progress'), in_review: count(read.open, 'in_review'), todo: count(read.open, 'todo'), ...more('open') };
  if (read.done) {
    const since = now - DONE_DAYS * DAY;
    view.done = { total: read.done.filter((r) => r.status === 'done' && Date.parse(str(r.completedAt) ?? '') >= since).length, ...more('done') };
  }
  if (read.blocked) {
    const rows = read.blocked
      .filter((r) => r.status === 'blocked')
      .map((r) => {
        const at = Date.parse(str(r.updatedAt) ?? '');
        const { name, agentId } = who(r);
        return { ...(str(r.identifier) ? { code: str(r.identifier) } : {}), title: title(r.title), ...(name ? { who: name } : {}), ...(agentId ? { agentId } : {}), ...(Number.isFinite(at) ? { at } : {}) };
      })
      .sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
    view.blocked = { list: rows.slice(0, STUCK_SHOWN), total: rows.length, ...more('blocked') };
  }
  return view;
}
