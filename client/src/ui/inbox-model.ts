// Rótulos e respostas das pendências (sem DOM, testados em inbox-model.test.ts).
import { tr } from '../../../shared/i18n';
import type { InboxDetail, InboxItem, InboxQuestion } from '../../../shared/types';

export function kindLabel(kind: InboxItem['kind'], person?: string): string {
  if (kind === 'held') return tr('Com {0}', [person ?? tr('pessoa')]);
  if (kind === 'asked') return tr('{0} pediu', [person ?? tr('pessoa')]);
  if (kind === 'review') return tr('Para revisar');
  if (kind === 'question') return tr('Pergunta do agente');
  if (kind === 'blocked') return tr('Travada');
  if (kind === 'recovery') return tr('Precisa de recuperação');
  if (kind === 'done') return tr('Concluída');
  if (kind === 'task') return tr('Tarefa para você');
  if (kind === 'sent') return tr('Você pediu');
  return tr('Precisa de você');
}

/** O que um comentário vai provocar, dito antes do envio. */
export function commentHint(effect: InboxDetail['comment']): string {
  if (effect === 'reopens') return tr('O comentário reabre a tarefa e o agente volta a trabalhar.');
  if (effect === 'wakes') return tr('O comentário chama o agente.');
  if (effect === 'silent') return tr('O comentário fica na tarefa, mas ela continua esperando por você.');
  return '';
}

/** O que foi marcado numa pergunta, no formato que o servidor confere. */
export function answerOf(q: InboxQuestion, checked: readonly string[], other: string): { questionId: string; optionIds: string[]; otherText?: string } {
  const otherText = other.trim();
  return { questionId: q.id, optionIds: [...checked], ...(otherText ? { otherText } : {}) };
}

/** Filtro das pendências: o agente (pelo nome) ou `''` = as que não têm agente; null = todas. */
export type AgentFilter = string | null;

/** Os agentes da lista com quantas pendências cada um tem, em ordem alfabética; as sem agente (`''`) por último. */
export function agentsOf(items: readonly InboxItem[]): { agent: string; count: number }[] {
  const by = new Map<string, number>();
  for (const i of items) by.set(i.agent ?? '', (by.get(i.agent ?? '') ?? 0) + 1);
  return [...by].map(([agent, count]) => ({ agent, count })).sort((a, b) => Number(!a.agent) - Number(!b.agent) || a.agent.localeCompare(b.agent));
}

export function ofAgent(items: readonly InboxItem[], agent: AgentFilter): InboxItem[] {
  return items.filter((i) => agent === null || (i.agent ?? '') === agent);
}

/** Quem espera por esta pessoa: as pendências de cada agente do escritório (o que ela pediu a outras não conta). */
export function callsOf(items: readonly InboxItem[]): Map<string, number> {
  const by = new Map<string, number>();
  for (const i of items) if (i.agentId && i.kind !== 'sent') by.set(i.agentId, (by.get(i.agentId) ?? 0) + 1);
  return by;
}

/** O que vem depois deste item na fila; o que a pessoa pediu a outras não espera por ela e fica fora. */
export function following(queue: readonly InboxItem[], ref: string): InboxItem[] {
  const at = queue.findIndex((i) => i.ref === ref);
  return at < 0 ? [] : queue.slice(at + 1).filter((i) => i.kind !== 'sent');
}

/** O código da tarefa num link interno do Paperclip (`/ABC/issues/ABC-1`); undefined = não é um. */
export function issueCode(href: string): string | undefined {
  return /^\/[A-Za-z][A-Za-z0-9]*\/issues\/([A-Za-z][A-Za-z0-9]*-\d+)(?:[/?#].*)?$/.exec(href)?.[1].toUpperCase();
}

/** Link interno do Paperclip como texto: "Tabela de preços (ABC-1)", ou só o código; undefined = não é um. */
export function issueLabel({ text, href }: { text: string; href: string }): string | undefined {
  const code = issueCode(href);
  if (!code) return undefined;
  return !text || text.toUpperCase().includes(code) ? code : `${text} (${code})`;
}
