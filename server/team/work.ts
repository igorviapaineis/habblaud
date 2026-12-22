// O trabalho de um agente do Paperclip no cartão dele (specs/010-escritorio-decisao/): as tarefas abertas e a última
// concluída, no lugar de moedinhas e partidas. Quem pode ver é decidido em inbox.ts.
import { maskSecrets } from '../../shared/activity';
import type { WorkView } from '../../shared/types';

type Rec = Record<string, unknown>;
type Open = WorkView['open'][number];

/** Os estados abertos na ordem do cartão: o que anda, o que travou, o que espera revisão e o que ainda não começou. */
export const WORK_ORDER: readonly Open['status'][] = ['in_progress', 'blocked', 'in_review', 'todo'];
/** Quantas abertas se leem e quantas o cartão mostra. */
export const WORK_READ = 50;
const WORK_SHOWN = 5;

const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

function task(raw: Rec): { code?: string; title: string } {
  const title = maskSecrets(str(raw.title) ?? '');
  const code = str(raw.identifier);
  return { ...(code ? { code } : {}), title: title.length > 200 ? `${title.slice(0, 200)}…` : title };
}

/** Montado campo a campo: da tarefa só vão o código, o título, a situação e a data. */
export function workView(open: readonly Rec[], done: readonly Rec[]): WorkView {
  const rows = open.flatMap((raw) => {
    const status = WORK_ORDER.find((s) => s === raw.status);
    return status ? [{ ...task(raw), status }] : [];
  });
  // Ordenação estável: dentro de cada estado fica a mais recente primeiro, como veio.
  rows.sort((a, b) => WORK_ORDER.indexOf(a.status) - WORK_ORDER.indexOf(b.status));
  const last = done.find((raw) => raw.status === 'done');
  const at = last && Date.parse(str(last.completedAt) ?? str(last.updatedAt) ?? '');
  return {
    linked: true,
    open: rows.slice(0, WORK_SHOWN),
    total: rows.length,
    ...(open.length >= WORK_READ ? { more: true as const } : {}),
    ...(last ? { last: { ...task(last), ...(at ? { at } : {}) } } : {}),
  };
}
