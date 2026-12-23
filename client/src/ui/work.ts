// "Trabalho" no cartão de um agente do Paperclip (modo equipe, specs/010-escritorio-decisao/): as pendências da própria
// pessoa com ele, as tarefas abertas e a última entrega. Lido com a chave da pessoa, fora do snapshot; texto do
// Paperclip sempre como texto.
import { tr } from '../../../shared/i18n';
import type { AgentInfo, WorkView } from '../../../shared/types';
import { access } from '../net/access';
import type { UiContext } from './context';
import { h, setHidden, setText } from './dom';
import { formatDateTime } from './format';
import { isPerson } from './team-mode';

/** Com o cartão aberto, relê neste intervalo (e na hora quando o agente começa ou termina algo). */
const REFRESH_MS = 60_000;

export function workStatus(status: WorkView['open'][number]['status']): string {
  if (status === 'in_progress') return tr('Em andamento');
  if (status === 'blocked') return tr('Travada');
  return status === 'in_review' ? tr('Em revisão') : tr('A fazer');
}

export class WorkSection {
  readonly el: HTMLElement;
  private readonly extra = h('span', { class: 'ui-sec__extra' });
  private readonly calls = h('button', { class: 'ui-btn ui-tasks__calls', type: 'button', on: { click: () => this.ctx.openCalls?.(this.id) } });
  private readonly note = h('p', { class: 'ui-inbox__note', role: 'status' });
  private readonly list = h('ul', { class: 'ui-tasks__list' });
  private readonly last = h('p', { class: 'ui-tasks__last' });
  private id = '';
  private key = '';
  private readAt = 0;
  /** Agente que a pessoa não vê (lista "agents" da ACL): sem a seção. */
  private denied = false;
  /** Pedido em andamento: a resposta de outro agente é ignorada. */
  private seq = 0;

  constructor(private readonly ctx: UiContext) {
    this.el = h(
      'section',
      { class: 'ui-sec ui-tasks' },
      h('div', { class: 'ui-sec__head' }, h('h3', { class: 'ui-sec__title', text: tr('Tarefas abertas') }), this.extra),
      this.calls,
      this.note,
      this.list,
      this.last,
    );
  }

  /** O servidor recusou este agente? A ficha também esconde "Ver execução", que segue a mesma regra. */
  refuses(id: string): boolean {
    return this.denied && this.id === id;
  }

  render(a: AgentInfo, live: boolean): void {
    const on = live && !!access().inbox && a.id.startsWith('paperclip:') && !isPerson(a);
    if (!on || a.id !== this.id) {
      this.seq++;
      this.key = '';
      this.id = on ? a.id : '';
      this.denied = false;
      this.show(null, on ? tr('Carregando...') : '');
    }
    setHidden(this.el, !on || this.denied);
    if (!on) return;
    const n = this.ctx.calls?.(a.id) ?? 0;
    setText(this.calls, n === 1 ? tr('Ver a pendência que espera por você') : tr('Ver as {0} pendências que esperam por você', [n]));
    setHidden(this.calls, !n);
    const key = `${a.id}|${a.status}|${n}`;
    if (key === this.key && Date.now() - this.readAt < REFRESH_MS) return;
    this.key = key;
    this.readAt = Date.now();
    void this.load(a.id);
  }

  private async load(id: string): Promise<void> {
    const mine = ++this.seq;
    const res = await fetch(`/api/team/work/${id}`, { credentials: 'same-origin', cache: 'no-store' }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (WorkView & { error?: string }) | null | undefined;
    if (mine !== this.seq) return;
    // 404 é a lista "agents"; 403 é a chave do Paperclip, que a pessoa resolve em "Ver execução". Falha passageira não muda.
    const denied = res?.status === 404 || (this.denied && !res?.ok);
    if (denied !== this.denied) this.ctx.invalidate();
    this.denied = denied;
    setHidden(this.el, this.denied);
    if (this.denied) return;
    if (res?.status === 403) return this.show(null, data?.error ?? tr('Não deu para ler as tarefas agora.'));
    // Falhou agora: o que já estava na tela fica, com o aviso.
    if (!res?.ok || !data || !Array.isArray(data.open)) {
      setText(this.note, tr('Não deu para ler as tarefas agora.'));
      return setHidden(this.note, false);
    }
    this.show(data, data.linked ? (data.open.length ? '' : tr('Nenhuma tarefa aberta.')) : tr('Sua conta do Paperclip ainda não está ligada ao escritório. Peça ao administrador.'));
  }

  private show(v: WorkView | null, note: string): void {
    setText(this.note, note);
    setHidden(this.note, !note);
    setText(this.extra, v?.total ? `${v.total}${v.more ? '+' : ''}` : '');
    this.list.replaceChildren(
      ...(v?.open ?? []).map((t) =>
        h('li', { class: `ui-tasks__item is-${t.status}` }, h('span', { class: 'ui-tasks__title', text: t.title }), h('span', { class: 'ui-inbox__meta', text: [workStatus(t.status), t.code].filter(Boolean).join(' · ') })),
      ),
    );
    setHidden(this.list, !v?.open.length);
    const l = v?.last;
    setText(this.last, l ? tr('Última entrega: {0}', [[l.title, l.at ? formatDateTime(l.at) : ''].filter(Boolean).join(' · ')]) : '');
    setHidden(this.last, !l);
  }
}
