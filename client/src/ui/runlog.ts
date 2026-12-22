// "Ver execução" (modo equipe, specs/004-recentes-agenda-execucao/): no lugar do terminal, o que um agente do Paperclip
// está fazendo na execução atual (ou fez na última): o texto dele, as ferramentas (só nome e estado) e o resultado. Lê o
// registro em pedaços enquanto a janela está aberta. O texto do agente sai formatado (ui/markdown.ts), nunca como HTML.
import { tr } from '../../../shared/i18n';
import { mergeRunEvents, shownRunEvents } from '../../../shared/runlog';
import type { RunEvent, RunView } from '../../../shared/types';
import type { UiComponent, UiContext } from './context';
import { h, iconButton, setText } from './dom';
import { formatClock, formatDateTime } from './format';
import { ICONS } from './icons';
import { issueLabel } from './inbox-model';
import { renderMarkdown } from './markdown';

const POLL_MS = 3_000;
/** Aba escondida: só de vez em quando. */
const IDLE_MS = 15_000;

/** O resultado que o Paperclip dá como uma palavra só (ex.: "completed") vira texto; o resto (o resumo) fica. */
function resultText(text: string): string {
  const word = text.trim().toLowerCase();
  if (word === 'completed' || word === 'succeeded' || word === 'success') return tr('concluída');
  if (word === 'failed' || word === 'error') return tr('falhou');
  if (word === 'cancelled' || word === 'canceled') return tr('cancelada');
  return text;
}

export class RunPanel implements UiComponent {
  readonly el: HTMLElement;
  private readonly title = h('h2', { text: tr('Execução') });
  private readonly status = h('p', { class: 'ui-inbox__note', role: 'status' });
  private readonly list = h('div', { class: 'ui-run__list' });
  private agentId = '';
  private run: string | undefined;
  private next = 0;
  private events: RunEvent[] = [];
  /** O que cada linha da tela mostra, para refazer só as que mudaram. */
  private rows: string[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Pedido em andamento: resposta de outro agente é ignorada. */
  private seq = 0;

  constructor(private readonly ctx: UiContext) {
    const close = iconButton(ICONS.close, tr('Fechar execução'), () => this.hide(), 'ui-icon-btn--sm');
    this.el = h(
      'div',
      { class: 'ui-popover ui-inbox ui-run', role: 'dialog', tabIndex: -1, attrs: { 'aria-label': tr('Execução'), popover: 'auto' } },
      h('div', { class: 'ui-popover__head' }, this.title, close),
      h('div', { class: 'ui-inbox__body' }, this.status, this.list),
    );
    this.el.addEventListener('toggle', () => {
      if (!this.isOpen) this.stop();
      this.ctx.invalidate();
    });
  }

  render(): void {}

  get isOpen(): boolean {
    return this.el.matches(':popover-open');
  }

  get openAgentId(): string {
    return this.isOpen ? this.agentId : '';
  }

  hide(): void {
    if (this.isOpen) this.el.hidePopover();
  }

  toggle(agentId: string): void {
    if (this.isOpen && this.agentId === agentId) return this.hide();
    this.stop();
    this.agentId = agentId;
    this.run = undefined;
    this.next = 0;
    this.events = [];
    setText(this.title, tr('Execução de {0}', [this.ctx.agent(agentId)?.name ?? tr('agente')]));
    setText(this.status, tr('Carregando...'));
    this.list.replaceChildren();
    this.rows = [];
    if (!this.isOpen) this.el.showPopover();
    this.el.focus();
    void this.poll();
  }

  private stop(): void {
    this.seq++;
    if (this.timer) clearTimeout(this.timer);
    this.timer = undefined;
  }

  private async poll(): Promise<void> {
    const mine = ++this.seq;
    let wait = POLL_MS;
    try {
      const q = this.run ? `?run=${this.run}&offset=${this.next}` : '';
      const res = await fetch(`/api/team/run/${this.agentId}${q}`, { credentials: 'same-origin', cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as (RunView & { error?: string }) | null;
      if (mine !== this.seq) return;
      // Sem acesso (conta desligada, ACL ou alcance da chave): o que já estava na tela sai.
      if (res.status === 403 || res.status === 404 || data?.linked === false) {
        this.run = undefined;
        this.next = 0;
        this.events = [];
        this.list.replaceChildren();
        this.rows = [];
        setText(this.status, data?.linked === false ? tr('Sua conta do Paperclip ainda não está ligada ao escritório. Peça ao administrador.') : (data?.error ?? tr('agente não encontrado')));
        return;
      }
      if (!res.ok || !data || !('events' in data)) throw new Error(data?.error ?? tr('o Paperclip não respondeu; confira lá antes de repetir'));
      // Outra execução começou: a lista recomeça.
      const other = data.run !== this.run;
      if (other) this.events = [];
      this.run = data.run;
      this.next = data.next;
      mergeRunEvents(this.events, data.events);
      setText(this.status, data.gone && !data.running ? `${this.describe(data)} ${tr('O Paperclip não guarda mais o registro dela.')}` : this.describe(data));
      if (other || data.events.length) this.draw(data.events.length > 0);
    } catch (e) {
      if (mine !== this.seq) return;
      setText(this.status, e instanceof Error ? e.message : String(e));
      wait = IDLE_MS;
    }
    if (mine === this.seq && this.isOpen) this.timer = setTimeout(() => void this.poll(), document.visibilityState === 'visible' ? wait : IDLE_MS);
  }

  private describe(v: RunView): string {
    if (!v.run) return tr('Este agente ainda não executou nada.');
    if (v.running) return v.startedAt ? tr('Rodando desde {0}.', [formatClock(v.startedAt, false)]) : tr('Rodando.');
    const when = v.finishedAt ?? v.startedAt;
    const how = v.status === 'succeeded' ? tr('concluída') : v.status === 'failed' ? tr('falhou') : v.status === 'cancelled' ? tr('cancelada') : (v.status ?? '');
    return when ? tr('Última execução: {0} em {1}.', [how, formatDateTime(when)]) : tr('Última execução: {0}.', [how]);
  }

  private draw(grew: boolean): void {
    // Quem rolou para cima para ler não é puxado para o fim.
    const atEnd = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 40;
    // Notas do Paperclip (linhas de sistema, em inglês) não vão à tela; o leitor ainda as usa para separar o texto.
    // Só as linhas que mudaram são refeitas: as outras guardam o foco de um link e a rolagem de uma tabela.
    // ponytail: passou de RUN_EVENTS_MAX a lista anda e todas são refeitas.
    const shown = shownRunEvents(this.events);
    const keys = shown.map((e) => JSON.stringify(e));
    shown.forEach((e, i) => {
      if (keys[i] === this.rows[i]) return;
      const old = this.list.children[i];
      if (old) old.replaceWith(this.row(e));
      else this.list.append(this.row(e));
    });
    while (this.list.children.length > keys.length) this.list.lastElementChild!.remove();
    this.rows = keys;
    if (grew && atEnd) this.list.scrollTop = this.list.scrollHeight;
  }

  private row(e: RunEvent): HTMLElement {
    if (e.kind === 'text') return this.markdown(e.text, 'ui-run__text ui-md');
    if (e.kind === 'result') {
      const box = this.markdown(resultText(e.text), 'ui-run__text ui-run__result ui-md');
      // O rótulo entra depois de formatar: na frente do texto, estragaria uma tabela ou um título na primeira linha.
      const label = tr('Resultado: {0}', ['']);
      const first = box.firstElementChild;
      if (first?.matches('.ui-md__p')) first.prepend(label);
      else box.prepend(h('p', { class: 'ui-md__p', text: label.trim() }));
      return box;
    }
    if (e.kind === 'note') return h('p', { class: 'ui-inbox__meta', text: e.text });
    const state = e.status === 'done' ? tr('feito') : e.status === 'failed' ? tr('falhou') : tr('rodando');
    return h('p', { class: `ui-run__tool is-${e.status ?? 'running'}`, text: `${e.name ?? tr('ferramenta')} · ${state}` });
  }

  /** O texto formatado; link para uma tarefa vira o código dela, como nas Pendências. */
  private markdown(source: string, cls: string): HTMLElement {
    const box = h('div', { class: cls });
    box.append(
      renderMarkdown(source, (link) => {
        const label = issueLabel(link);
        return label ? document.createTextNode(label) : undefined;
      }),
    );
    return box;
  }
}
