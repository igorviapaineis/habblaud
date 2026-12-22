// "Mural da empresa" (modo equipe, specs/010-escritorio-decisao/): metas, tarefas por situação e o que está travado, só
// para quem administra a conta (o servidor confere de novo). Dados por pedido próprio, fora do snapshot; texto do
// Paperclip sempre como texto. Sem custos.
import { tr } from '../../../shared/i18n';
import type { BoardView } from '../../../shared/types';
import { access } from '../net/access';
import { createAvatar } from './avatar';
import type { UiComponent, UiContext } from './context';
import { h, iconButton, setStyleVar, setText } from './dom';
import { formatClock } from './format';
import { ICONS } from './icons';
import { ownPopover, placeUnder } from './team-mode';

/** Aberto, relê neste intervalo. */
const REFRESH_MS = 60_000;
const DAY = 86_400_000;
const ICON =
  '<svg class="ui-px-icon" width="20" height="20" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M0 1h10v8H0zM1 2v6h8V2zM2 3h2v3H2zM5 3h3v2H5zM5 6h2v1H5z"/></svg>';

/** A sala que também abre o mural: a que tem este nome nos setores. Com mais de uma empresa, a sala é "Empresa · Setor". */
export const isBoardRoom = (name: string | undefined): boolean => name?.split(' · ').pop()!.trim().toLowerCase() === 'diretoria';

/** Há quanto tempo a tarefa travada não muda. */
export function stuckFor(at: number, now: number): string {
  const days = Math.floor((now - at) / DAY);
  if (days < 1) return tr('mudou hoje');
  return days === 1 ? tr('sem novidade há 1 dia') : tr('sem novidade há {0} dias', [days]);
}

type Count = { label: string; n?: number; more?: boolean; color: string };

/** As linhas de contagem; `n` ausente = não deu para ler. */
export function counts(v: BoardView): { open: Count[]; done: Count } {
  const more = !!v.open?.more;
  return {
    open: [
      { label: tr('Em andamento'), n: v.open?.in_progress, more, color: 'var(--st-working)' },
      { label: tr('Em revisão'), n: v.open?.in_review, more, color: 'var(--st-waiting)' },
      { label: tr('Travadas'), n: v.blocked?.total, more: !!v.blocked?.more, color: 'var(--lv-crit)' },
      { label: tr('A fazer'), n: v.open?.todo, more, color: 'var(--st-idle)' },
    ],
    done: { label: tr('Concluídas em 7 dias'), n: v.done?.total, more: !!v.done?.more, color: 'var(--st-done)' },
  };
}

const LEVEL = { company: () => tr('Meta da empresa'), team: () => tr('Meta da equipe'), agent: () => tr('Meta de um agente'), task: () => tr('Meta de uma tarefa') };

const note = (text: string) => h('p', { class: 'ui-inbox__note', role: 'status', text });
const heading = (text: string) => h('h3', { class: 'ui-inbox__heading', text });

export class Board implements UiComponent {
  readonly button: HTMLButtonElement;
  readonly el: HTMLElement;
  private readonly when = h('span', { class: 'ui-inbox__meta ui-board__read' });
  private readonly body = h('div', { class: 'ui-inbox__body' });
  private view: BoardView | null = null;
  private error = '';
  private started = false;
  /** Pedido em andamento: resposta de um anterior (ou de quem perdeu o acesso) é ignorada. */
  private seq = 0;

  constructor(private readonly ctx: UiContext) {
    this.button = iconButton(ICON, tr('Mural da empresa: metas, tarefas e o que está travado'), () => this.toggle(), 'ui-btn-inbox');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.append(h('span', { class: 'ui-tool__label', text: tr('Mural') }));
    this.button.hidden = true;
    this.el = h(
      'div',
      { class: 'ui-popover ui-inbox ui-board', role: 'dialog', tabIndex: -1, attrs: { 'aria-label': tr('Mural da empresa'), popover: 'auto' } },
      h('div', { class: 'ui-popover__head' }, h('h2', { text: tr('Mural da empresa') }), this.when, iconButton(ICONS.close, tr('Fechar mural'), () => this.hide(), 'ui-icon-btn--sm')),
      this.body,
    );
    ownPopover(this.button, this.el);
  }

  render(): void {
    const on = !!access().teamView;
    this.button.hidden = !on;
    // Perdeu o acesso: fecha e esquece o que já tinha lido, também o que ainda está chegando.
    if (!on && (this.view || this.isOpen)) this.forget();
    if (!on || this.started) return;
    this.started = true;
    setInterval(() => {
      if (this.isOpen && document.visibilityState === 'visible') void this.load();
    }, REFRESH_MS);
  }

  private get isOpen(): boolean {
    return this.el.matches(':popover-open');
  }

  private hide(): void {
    if (this.isOpen) this.el.hidePopover();
  }

  private forget(): void {
    this.seq++;
    this.view = null;
    this.hide();
    this.body.replaceChildren();
  }

  toggle(): void {
    if (this.isOpen) return this.hide();
    if (!access().teamView) return;
    this.el.showPopover();
    this.draw();
    this.el.focus();
    void this.load();
  }

  private async load(): Promise<void> {
    const mine = ++this.seq;
    const res = await fetch('/api/team/board', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (BoardView & { error?: string }) | null | undefined;
    if (mine !== this.seq) return;
    if (res?.status === 403) return this.forget();
    // Falhou agora: o que já estava na tela fica, com o aviso e a hora da última leitura.
    if (res?.ok && data && typeof data.linked === 'boolean') ((this.view = data), (this.error = ''));
    else this.error = data?.error ?? tr('o Paperclip não respondeu; confira lá antes de repetir');
    if (this.isOpen) this.draw();
  }

  private draw(): void {
    const v = this.view;
    setText(this.when, v ? (this.error ? tr('Última leitura: {0}', [formatClock(v.at, false)]) : tr('lido agora, {0}', [formatClock(v.at, false)])) : '');
    // Redesenhar troca os botões: o foco volta ao mesmo, para quem anda pelo teclado.
    const at = [...this.body.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement);
    const kids: Node[] = this.error ? [note(this.error)] : [];
    if (!v) kids.push(...(this.error ? [] : [note(tr('Carregando...'))]));
    else if (!v.linked) kids.push(note(tr('Sua conta do Paperclip ainda não está ligada ao escritório. Peça ao administrador.')));
    else kids.push(...this.goals(v), h('div', { class: 'ui-board__cols' }, this.tasks(v), this.stuck(v)));
    this.body.replaceChildren(...kids);
    if (at >= 0) (this.body.querySelectorAll('button')[at] ?? this.el).focus();
    placeUnder(this.el, this.button);
  }

  private goals(v: BoardView): Node[] {
    const g = v.goals;
    const out: Node[] = [heading(tr('Metas ativas'))];
    if (!g) return [...out, note(tr('Não deu para ler as metas agora.'))];
    if (g.active.length)
      out.push(
        h(
          'ul',
          { class: 'ui-board__cork' },
          ...g.active.map((goal) => h('li', { class: 'ui-board__note' }, h('span', { class: 'ui-board__goal', text: goal.title }), h('span', { class: 'ui-board__level', text: LEVEL[goal.level]() }))),
        ),
      );
    else out.push(note(tr('Nenhuma meta ativa.')));
    const rest = g.total - g.active.length;
    const more = [rest > 0 ? tr('Mais {0} ativas', [rest]) : '', g.planned === 1 ? tr('Mais 1 planejada') : g.planned ? tr('Mais {0} planejadas', [g.planned]) : ''].filter(Boolean).join(' · ');
    if (more) out.push(h('span', { class: 'ui-inbox__meta', text: more }));
    return out;
  }

  private tasks(v: BoardView): HTMLElement {
    const { open, done } = counts(v);
    const max = Math.max(1, ...[...open, done].map((c) => c.n ?? 0));
    const row = (c: Count) => {
      const bar = h('div', { class: 'ui-board__bar', hidden: !c.n });
      setStyleVar(bar, '--c', c.color);
      setStyleVar(bar, '--w', `${Math.round(((c.n ?? 0) / max) * 100)}%`);
      return h('div', { class: 'ui-board__row' }, h('span', { text: c.label }), h('div', { class: 'ui-board__track', attrs: { 'aria-hidden': 'true' } }, bar), h('b', { text: c.n === undefined ? '?' : `${c.n}${c.more ? '+' : ''}` }));
    };
    const failed = open.some((c) => c.n === undefined) || done.n === undefined;
    return h('div', { class: 'ui-board__col' }, heading(tr('Tarefas abertas')), ...open.map(row), h('div', { class: 'ui-board__done' }, row(done)), failed ? note(tr('Não deu para ler as tarefas agora.')) : null);
  }

  private stuck(v: BoardView): HTMLElement {
    const col = h('div', { class: 'ui-board__col' }, heading(tr('Travadas, da mais antiga')));
    const b = v.blocked;
    if (!b) return (col.append(note(tr('Não deu para ler as tarefas travadas agora.'))), col);
    if (!b.list.length) col.append(note(tr('Nada travado.')));
    for (const t of b.list) {
      const agent = t.agentId ? this.ctx.agent(t.agentId) : undefined;
      const meta = h('span', { class: 'ui-inbox__meta' }, [t.code, t.who].filter(Boolean).map((s) => `${s} · `).join(''));
      if (t.at !== undefined) meta.append(h('span', { class: 'ui-board__when', text: stuckFor(t.at, v.at) }));
      const text = h('span', { class: 'ui-board__text' }, h('span', { class: 'ui-board__t', text: t.title }), meta);
      // Com o agente no escritório, a linha leva até ele; sem, é só leitura.
      if (!agent) col.append(h('div', { class: 'ui-board__stuck is-plain' }, text));
      else {
        const go = () => (this.hide(), this.ctx.select({ type: 'agent', id: agent.id }, { focus: true }));
        col.append(h('button', { class: 'ui-board__stuck', type: 'button', title: tr('Ir até {0}', [agent.name]), on: { click: go } }, createAvatar(agent, 'sm'), text));
      }
    }
    const rest = b.total - b.list.length;
    if (rest > 0) col.append(h('span', { class: 'ui-inbox__meta', text: tr('+{0} mais', [`${rest}${b.more ? '+' : ''}`]) }));
    return col;
  }
}
