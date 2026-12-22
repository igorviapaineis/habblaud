// A fila de decisão das Pendências (specs/010-escritorio-decisao/): a ordem, o agente que entregou cada revisão, os
// motivos do Paperclip no idioma do escritório e os links entre tarefas. Aqui só se lê; quem vê e quem pode agir
// continua em inbox.ts.
import { tr } from '../../shared/i18n';
import type { InboxItem } from '../../shared/types';

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Rec) : {});
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);

/** Leituras de revisão ao mesmo tempo e por quanto tempo vale o que já se sabe dela. */
const READS_AT_ONCE = 4;
const KEEP_MS = 10 * 60_000;

/** Primeiro o que trava alguém, depois as revisões, as tarefas da pessoa e, no fim, o que ela pediu a outras. */
function rank(kind: InboxItem['kind']): number {
  if (kind === 'question' || kind === 'blocked' || kind === 'recovery') return 0;
  if (kind === 'task') return 2;
  return kind === 'sent' ? 3 : 1;
}

/** Ordem da fila: por grupo e, dentro dele, a mais antiga primeiro (sem data, por último). */
export function byQueue(a: InboxItem, b: InboxItem): number {
  return rank(a.kind) - rank(b.kind) || (a.since ?? Infinity) - (b.since ?? Infinity) || 0;
}

/**
 * Quem entregou a revisão, e quem recebe a tarefa de volta em "pedir mudanças": o que a política diz, o último agente
 * que comentou ou o agente que a criou.
 */
export function returnAgent(issue: Rec, comments: readonly Rec[]): string | undefined {
  const last = comments
    .filter((c) => !c.deletedAt && str(c.authorAgentId))
    .reduce<Rec | undefined>((a, b) => (a && String(a.createdAt).localeCompare(String(b.createdAt)) > 0 ? a : b), undefined);
  return str(rec(rec(issue.executionState).returnAssignee).agentId) ?? str(last?.authorAgentId) ?? str(issue.createdByAgentId);
}

/** O agente de cada revisão, lido com a chave da própria pessoa e lembrado só para ela. */
export class ReviewAgents {
  private readonly known = new Map<string, { at: number; agentId?: string }>();

  constructor(private readonly now: () => number) {}

  /** Põe `reviewer` nas revisões da lista; a leitura que falha deixa a linha sem agente até a próxima. */
  async fill(
    email: string,
    entries: { kind: InboxItem['kind']; issueId?: string; reviewer?: string; item: InboxItem }[],
    get: (path: string) => Promise<unknown>,
  ): Promise<void> {
    for (const [k, v] of this.known) if (this.now() - v.at > KEEP_MS) this.known.delete(k);
    const queue = entries.filter((e) => e.kind === 'review' && e.issueId);
    const worker = async () => {
      for (let e = queue.shift(); e; e = queue.shift()) {
        const key = `${email}|${e.issueId}|${e.item.since ?? ''}`;
        let hit = this.known.get(key);
        if (!hit) {
          const path = `/issues/${encodeURIComponent(e.issueId!)}`;
          try {
            const issue = rec(await get(path));
            const comments = await get(`${path}/comments?order=desc&limit=20`);
            hit = { at: this.now(), agentId: returnAgent(issue, Array.isArray(comments) ? comments.map(rec) : []) };
          } catch {
            continue;
          }
          this.known.set(key, hit);
        }
        e.reviewer = hit.agentId;
      }
    };
    await Promise.all(Array.from({ length: READS_AT_ONCE }, worker));
  }
}

const KNOWN: Record<string, () => string> = {
  'Issue is in review and assigned to a user.': () => tr('Em revisão, com você.'),
  'Issue is in review with a linked pending approval.': () => tr('Em revisão, com uma aprovação pendente.'),
  'Issue is in review without a maintained reviewer, interaction, approval, monitor, run, wake, or recovery path.': () =>
    tr('Em revisão, mas sem ninguém para revisar.'),
  'Run failed after automatic retries were exhausted.': () => tr('A execução falhou mesmo depois das novas tentativas.'),
  'Recovery action is assigned to a human owner.': () => tr('A recuperação está com uma pessoa.'),
  'Recovery action escalated to a human owner.': () => tr('A recuperação foi passada para uma pessoa.'),
  'Agent is in error status and needs operator action or dismissal.': () => tr('O agente está com erro e precisa de alguém.'),
  'An agent decision is waiting for a board response.': () => tr('Um agente espera uma decisão.'),
  'Join request is pending approval.': () => tr('Um pedido de entrada espera aprovação.'),
};

/** O motivo que o Paperclip manda em inglês, no idioma do escritório; um que não se conhece fica como veio. */
export function reasonText(why: string): string {
  const known = Object.hasOwn(KNOWN, why) ? KNOWN[why] : undefined;
  if (known) return known();
  const m = /^Blocks (\d+) [a-z]+(?: and needs human attention\.|; choose the next owner or action\.)$/.exec(why);
  if (!m) return why;
  const n = Number(m[1]);
  if (n === 0) return tr('Está parada e precisa de alguém.');
  return n === 1 ? tr('Trava 1 tarefa e precisa de alguém.') : tr('Trava {0} tarefas e precisa de alguém.', [n]);
}

/**
 * Endereço completo de uma tarefa do Paperclip vira o link interno (`/ABC/issues/ABC-1`), que a página abre como
 * pendência ou mostra só pelo código: quem não usa o Paperclip não recebe um link que não abre.
 */
export function issueLinks(source: string, base: string | undefined): string {
  if (!base || !URL.canParse(base)) return source;
  const origin = new URL(base).origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const link = new RegExp(`(?<!\\[)(\\]\\()?${origin}(/[A-Za-z][A-Za-z0-9]*/issues/([A-Za-z][A-Za-z0-9]*-\\d+))(?:[/?#][^\\s)>\\]]*)?`, 'g');
  return source.replace(link, (_all, inside: string | undefined, path: string, code: string) => (inside ? `](${path}` : `[${code}](${path})`));
}
