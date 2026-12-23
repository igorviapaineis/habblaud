// "Agenda" (modo equipe, specs/004-recentes-agenda-execucao/ e specs/009-agenda-calendario/): as próximas execuções das
// rotinas do Paperclip em lista por dia ou num calendário de semana ou mês, com "Rodar agora", e a criação e edição delas
// (specs/010-escritorio-decisao/, ui/routine-editor.ts). A lista também dá ao card
// do agente a próxima rotina dele. Dados só da própria pessoa, por pedido próprio; texto do Paperclip sempre como texto.
import { cronText } from '../../../shared/cron-text';
import { tr } from '../../../shared/i18n';
import type { AgendaItem, AgendaList } from '../../../shared/types';
import { access } from '../net/access';
import { addDays, ahead, firstDay, period, planned, shift, slots, type CalendarView, type Slot } from './agenda-calendar';
import type { UiComponent, UiContext } from './context';
import { h, holdReload, iconButton, setStyleVar } from './dom';
import { formatClock, formatDateTime } from './format';
import { ICONS } from './icons';
import { operated, RoutineEditor } from './routine-editor';
import { ownPopover, placeUnder } from './team-mode';

/** A lista que o card do agente usa é relida de tempos em tempos (a janela relê ao abrir). */
const POLL_MS = 5 * 60_000;
const ICON =
  '<svg class="ui-px-icon" width="20" height="20" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false">' +
  '<path fill="currentColor" d="M2 0h1v1h4V0h1v1h2v9H0V1h2zM1 3v6h8V3zM2 4h2v2H2z"/></svg>';

type View = 'list' | CalendarView;
const VIEW_KEY = 'habblaud.agenda.view';
/** Rotina que roda mais vezes que isso num dia vira uma entrada só, no topo do dia (semana). */
const DENSE = 24;
/** Rotinas por dia no mês antes do "+N". */
const MONTH_MAX = 3;

/** A visão escolhida da última vez (sem armazenamento, a semana). */
function savedView(): View {
  try {
    const v = localStorage.getItem(VIEW_KEY);
    return v === 'list' || v === 'month' ? v : 'week';
  } catch {
    return 'week';
  }
}

/** Uma cor por agente (ou rotina), a mesma entre leituras. */
function hue(text: string): number {
  let n = 0;
  for (const ch of text) n = (n * 31 + ch.charCodeAt(0)) >>> 0;
  return (n % 12) * 30;
}

type Period = ReturnType<typeof period>;
/** Uma rotina num dia: os horários dela nesse dia. */
type DayEntry = { item: AgendaItem; times: number[] };

/** "Hoje", "Amanhã" ou a data, para separar a lista por dia. */
export function dayLabel(at: number, now: number): string {
  const day = (t: number) => new Date(t).toDateString();
  if (day(at) === day(now)) return tr('Hoje');
  if (day(at) === day(now + 86_400_000)) return tr('Amanhã');
  return new Date(at).toLocaleDateString(undefined, { weekday: 'long', day: '2-digit', month: '2-digit' });
}

export class Agenda implements UiComponent {
  readonly button: HTMLButtonElement;
  readonly el: HTMLElement;
  private readonly body = h('div', { class: 'ui-inbox__body' });
  private list: AgendaList | null = null;
  private error = '';
  private notice = '';
  private started = false;
  private busy = false;
  /** Um id por rotina até o disparo dar certo: se a resposta se perder, o reenvio não roda duas vezes. */
  private readonly drafts = new Map<string, string>();
  /** Visão (Lista, Semana, Mês), anterior/próximo/Hoje e o período à vista, no cabeçalho da janela. */
  private readonly tools = h('div', { class: 'ui-agenda__tools' });
  private view: View = savedView();
  /** Um instante do período à vista (0 = o de hoje). */
  private anchor = 0;
  /** Rotina clicada no calendário e o horário clicado. */
  private picked: { ref: string; at: number } | null = null;
  private readonly first = firstDay(navigator.language);
  /** Execuções previstas do último período desenhado (clicar redesenha sem recalcular). */
  private memo: { key: string; plans: DayEntry[] } | null = null;
  /** Rotina sendo criada ou editada: ocupa a janela até salvar ou ser descartada, mesmo fechando e abrindo. */
  private editor: RoutineEditor | null = null;
  private readonly foot = h('div', { hidden: true });

  constructor(private readonly ctx: UiContext) {
    this.button = iconButton(ICON, tr('Agenda: próximas rotinas (M)'), () => this.toggle(), 'ui-btn-inbox');
    this.button.setAttribute('aria-haspopup', 'dialog');
    this.button.append(h('span', { class: 'ui-tool__label', text: tr('Agenda') }));
    this.button.hidden = true;
    const close = iconButton(ICONS.close, tr('Fechar agenda'), () => this.hide(), 'ui-icon-btn--sm');
    this.el = h(
      'div',
      { class: 'ui-popover ui-inbox', role: 'dialog', tabIndex: -1, attrs: { 'aria-label': tr('Agenda'), popover: 'auto' } },
      h('div', { class: 'ui-popover__head' }, h('h2', { text: tr('Agenda') }), this.tools, close),
      this.body,
      this.foot,
    );
    ownPopover(this.button, this.el);
    holdReload(() => !!this.editor?.dirty);
  }

  render(): void {
    const on = !!access().inbox;
    this.button.hidden = !on;
    // Perdeu o acesso: fecha e esquece a lista e a rotina que estava sendo editada.
    if (!on && (this.list || this.editor || this.isOpen)) {
      this.list = this.editor = null;
      this.hide();
      this.body.replaceChildren();
      this.foot.replaceChildren();
    }
    if (!on || this.started) return;
    this.started = true;
    void this.load();
    setInterval(() => {
      if (access().inbox && document.visibilityState === 'visible') void this.load();
    }, POLL_MS);
  }

  /** A próxima rotina de um agente do escritório, da última leitura. */
  nextFor(agentId: string): AgendaItem | undefined {
    // Horário que já passou não é o próximo (a lista é relida de tempos em tempos).
    const now = this.ctx.now();
    return this.list?.items.find((i) => i.agentId === agentId && i.next !== undefined && i.next > now);
  }

  private get isOpen(): boolean {
    return this.el.matches(':popover-open');
  }

  private hide(): void {
    if (this.isOpen) this.el.hidePopover();
  }

  private place(): void {
    placeUnder(this.el, this.button);
  }

  toggle(): void {
    if (this.isOpen) return this.hide();
    this.el.showPopover();
    this.notice = '';
    this.anchor = 0;
    this.picked = null;
    // draw() posiciona: aberta, a janela já tem a largura da visão.
    this.draw();
    this.el.focus();
    void this.load();
  }

  private async load(): Promise<void> {
    try {
      const res = await fetch('/api/team/agenda', { credentials: 'same-origin', cache: 'no-store' });
      const data = (await res.json().catch(() => null)) as (AgendaList & { error?: string }) | null;
      if (!res.ok || !data || !('items' in data)) throw new Error(data?.error ?? tr('o Paperclip não respondeu; confira lá antes de repetir'));
      this.list = data;
      this.error = '';
    } catch (e) {
      this.error = e instanceof Error ? e.message : String(e);
    }
    if (this.isOpen && !this.busy) this.draw();
    this.ctx.invalidate();
  }

  private async run(item: AgendaItem, button: HTMLButtonElement): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    button.disabled = true;
    try {
      const res = await fetch(`/api/team/agenda/${item.ref}/run`, {
        method: 'POST',
        credentials: 'same-origin',
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ draft: this.drafts.get(item.routine) ?? this.drafts.set(item.routine, crypto.randomUUID()).get(item.routine) }),
      });
      const data = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
      if (!res.ok || !data?.ok) throw new Error(data?.error ?? tr('o Paperclip não respondeu; confira lá antes de repetir'));
      this.drafts.delete(item.routine);
      this.notice = tr('"{0}" vai rodar agora.', [item.title]);
    } catch (e) {
      this.notice = e instanceof Error ? e.message : String(e);
    } finally {
      this.busy = false;
    }
    this.ctx.announce(this.notice);
    this.draw();
    this.focusIn('.ui-agenda__detail');
  }

  /** Abre o editor: rotina nova (sem `item`) ou uma da lista. */
  private edit(item?: AgendaItem): void {
    const editor = new RoutineEditor(this.ctx, item);
    editor.onDone = (notice) => {
      // Descartado enquanto salvava (perdeu o acesso): a janela não volta.
      if (this.editor !== editor) return;
      this.editor = null;
      this.notice = notice ?? '';
      if (notice) this.ctx.announce(notice);
      this.draw();
      this.el.focus();
      if (notice) void this.load();
    };
    this.editor = editor;
    this.draw();
    editor.focus();
  }

  /** Depois de redesenhar, o foco fica dentro da janela, para quem anda pelo teclado. */
  private focusIn(selector: string): void {
    this.body.querySelector<HTMLElement>(selector)?.focus();
  }

  private draw(): void {
    const e = this.editor;
    this.el.classList.toggle('is-editing', !!e);
    this.foot.hidden = !e;
    if (e) {
      // Já na tela: a releitura da lista não mexe no que a pessoa está escrevendo.
      if (e.el.parentElement !== this.body) {
        this.el.classList.remove('is-calendar');
        this.tools.replaceChildren();
        this.body.replaceChildren(e.el);
        this.foot.replaceChildren(e.foot);
      }
      if (this.isOpen) this.place();
      return;
    }
    // No celular, sempre a lista: a grade da semana não cabe.
    const narrow = matchMedia('(max-width: 600px)').matches;
    const view: View = narrow ? 'list' : this.view;
    const now = Date.now();
    const p = view === 'list' ? null : period(view, this.anchor || now, this.first);
    this.el.classList.toggle('is-calendar', !!p);
    this.drawTools(view, p, narrow);
    const children: Node[] = [];
    for (const text of [this.notice, this.error]) if (text) children.push(h('p', { class: 'ui-inbox__note', role: 'status', text }));
    if (!this.list) {
      if (!this.error) children.push(h('p', { class: 'ui-inbox__note', text: tr('Carregando...') }));
    } else if (!this.list.linked) children.push(h('p', { class: 'ui-inbox__note', text: tr('Sua conta do Paperclip ainda não está ligada ao escritório. Peça ao administrador.') }));
    else if (!this.list.items.length) children.push(h('p', { class: 'ui-inbox__note', text: tr('Nenhuma rotina agendada.') }));
    else if (p) children.push(...this.calendar(view as CalendarView, p, now));
    else {
      let group = '';
      for (const item of this.list.items) {
        const label = item.next !== undefined ? dayLabel(item.next, now) : tr('Pausadas ou sem horário');
        if (label !== group) children.push(h('h3', { class: 'ui-inbox__heading', text: (group = label) }));
        children.push(this.row(item));
      }
    }
    this.body.replaceChildren(...children);
    if (this.isOpen) this.place();
  }

  private drawTools(view: View, p: Period | null, narrow: boolean): void {
    // Redesenhar troca os botões: o foco volta ao mesmo, para quem anda pelo teclado.
    const act = (document.activeElement as HTMLElement | null)?.dataset.act;
    const kids: Node[] = [];
    // Só para quem opera algum agente (o servidor confere de novo).
    if (this.list?.linked && operated(this.ctx.store.snapshot?.agents ?? []).length)
      kids.push(h('button', { class: 'ui-btn ui-btn--accent ui-agenda__new', type: 'button', text: tr('Nova rotina'), attrs: { 'data-act': 'new' }, on: { click: () => this.edit() } }));
    if (p) {
      const week = view === 'week';
      const nav = (act: string, icon: string, label: string, off: boolean, n: number) => {
        const b = iconButton(icon, label, () => this.go(n), 'ui-icon-btn--sm');
        b.dataset.act = act;
        b.disabled = off;
        return b;
      };
      const today = h('button', { class: 'ui-agenda__today', type: 'button', text: tr('Hoje'), attrs: { 'data-act': 'today' }, on: { click: () => this.go(0) } });
      // Sem âncora = o período atual, o primeiro com execução prevista: nem "Hoje" nem para trás.
      today.disabled = !this.anchor;
      kids.push(
        h(
          'div',
          { class: 'ui-agenda__nav' },
          nav('prev', ICONS.chevronLeft, week ? tr('Semana anterior') : tr('Mês anterior'), !this.anchor, -1),
          today,
          nav('next', ICONS.chevronRight, week ? tr('Próxima semana') : tr('Próximo mês'), false, 1),
        ),
        h('span', { class: 'ui-agenda__period', text: this.title(view as CalendarView, p) }),
      );
    }
    if (!narrow) {
      const group = h('div', { class: 'ui-seg ui-agenda__views', role: 'radiogroup', attrs: { 'aria-label': tr('Ver a agenda como') } });
      for (const [v, text] of [
        ['list', tr('Lista')],
        ['week', tr('Semana')],
        ['month', tr('Mês')],
      ] as const)
        group.append(h('button', { class: 'ui-seg__opt', type: 'button', role: 'radio', text, attrs: { 'aria-checked': String(v === view), 'data-act': v }, on: { click: () => this.pick(v) } }));
      kids.push(group);
    }
    this.tools.replaceChildren(...kids);
    if (act) this.tools.querySelector<HTMLElement>(`[data-act="${act}"]:not(:disabled)`)?.focus();
  }

  private pick(view: View): void {
    this.view = view;
    this.anchor = 0;
    this.picked = null;
    try {
      localStorage.setItem(VIEW_KEY, view);
    } catch {
      // Sem armazenamento: a escolha vale até fechar a aba.
    }
    this.draw();
  }

  /** Semana ou mês à frente (1), atrás (-1) ou o de hoje (0). */
  private go(n: number): void {
    const view = this.view as CalendarView;
    const t = shift(view, this.anchor || Date.now(), n);
    // Antes do período atual não há execução prevista: volta para o atual.
    this.anchor = n && ahead(view, t, Date.now()) ? t : 0;
    this.picked = null;
    this.draw();
  }

  private title(view: CalendarView, p: Period): string {
    if (view === 'month') return new Date(this.anchor || Date.now()).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(p.start, p.end - 1);
  }

  /** As execuções previstas de cada rotina no período, do agora para a frente (agenda-calendar.ts). */
  private plans(p: Period, now: number): DayEntry[] {
    const list = this.list as AgendaList;
    const from = Math.max(p.start, now);
    const key = `${list.at}|${p.start}|${p.end}|${Math.floor(now / 60_000)}`;
    if (this.memo?.key === key) return this.memo.plans;
    // Os quartos de hora do período, uma vez por fuso (as rotinas quase sempre dividem o mesmo).
    const cache = new Map<string, Slot[] | null>();
    const wall = (tz: string | undefined) => {
      if (!cache.has(tz ?? '')) cache.set(tz ?? '', slots(tz, from, p.end));
      return cache.get(tz ?? '') ?? null;
    };
    const plans = list.items.map((item) => ({ item, times: planned(item, list.at, from, p.end, wall) }));
    this.memo = { key, plans };
    return plans;
  }

  private calendar(view: CalendarView, p: Period, now: number): Node[] {
    // Por dia, cada rotina com os horários dela nesse dia, na ordem do primeiro horário.
    const days = p.days.map((): DayEntry[] => []);
    for (const { item, times } of this.plans(p, now)) {
      let i = 0;
      for (let d = 0; d < p.days.length && i < times.length; d++) {
        const end = p.days[d + 1] ?? p.end;
        const start = i;
        while (i < times.length && times[i] < end) i++;
        if (i > start) days[d].push({ item, times: times.slice(start, i) });
      }
    }
    for (const list of days) list.sort((a, b) => a.times[0] - b.times[0]);
    // Rotina de minutos em minutos (mais de DENSE num dia do período): uma entrada por dia em todos os dias.
    const dense = new Set(days.flatMap((list) => list.filter((e) => e.times.length > DENSE).map((e) => e.item)));
    const out: Node[] = [view === 'week' ? this.weekGrid(p, days, dense, now) : this.monthGrid(p, days, dense, now)];
    const off = this.list?.items.filter((i) => i.paused || i.next === undefined) ?? [];
    if (off.length) out.push(h('h3', { class: 'ui-inbox__heading', text: tr('Pausadas ou sem horário') }), ...off.map((i) => this.row(i)));
    const picked = this.picked;
    const item = picked && this.list?.items.find((i) => i.ref === picked.ref);
    if (picked && item) {
      const close = iconButton(ICONS.close, tr('Fechar detalhe'), () => ((this.picked = null), this.draw(), this.focusIn('.ui-cal')), 'ui-icon-btn--sm');
      out.push(h('div', { class: 'ui-agenda__detail', tabIndex: -1, role: 'region', attrs: { 'aria-label': item.title } }, this.row(item, picked.at), close));
    }
    return out;
  }

  private dayHead(day: number, now: number): HTMLElement {
    const today = addDays(now, 0);
    const d = new Date(day);
    return h(
      'div',
      { class: `ui-cal__dayhead${day === today ? ' is-today' : ''}${day < today ? ' is-past' : ''}` },
      h('span', { text: d.toLocaleDateString(undefined, { weekday: 'short' }) }),
      h('b', { text: String(d.getDate()) }),
    );
  }

  private weekGrid(p: Period, days: DayEntry[][], dense: Set<AgendaItem>, now: number): HTMLElement {
    const grid = h('div', { class: 'ui-cal ui-cal--week', role: 'group', tabIndex: -1, attrs: { 'aria-label': this.title('week', p) } });
    grid.append(h('div', { class: 'ui-cal__corner' }), ...p.days.map((d) => this.dayHead(d, now)));
    // Rotina de minutos em minutos: uma entrada por dia, no topo, em vez de dezenas pela grade.
    if (dense.size) {
      grid.append(h('div', { class: 'ui-cal__hour', text: tr('Várias vezes') }));
      days.forEach((list, i) => {
        const chips = list.filter((e) => dense.has(e.item)).map((e) => this.chip(e.item, e.times[0], e.times.length, false));
        grid.append(h('div', { class: `ui-cal__cell${(p.days[i + 1] ?? p.end) <= now ? ' is-past' : ''}` }, ...chips));
      });
    }
    // Cada horário vai na linha da hora local dele (getHours): na troca de horário de verão, faixa de 1h somada à
    // meia-noite repetiria ou pularia uma linha.
    const rows = days.map((list) => {
      const byHour = new Map<number, { at: number; el: HTMLElement }[]>();
      for (const e of list) {
        if (dense.has(e.item)) continue;
        const mine = new Map<number, number[]>();
        for (const t of e.times) {
          const hour = new Date(t).getHours();
          mine.set(hour, [...(mine.get(hour) ?? []), t]);
        }
        for (const [hour, ts] of mine) byHour.set(hour, [...(byHour.get(hour) ?? []), { at: ts[0], el: this.chip(e.item, ts[0], ts.length, true) }]);
      }
      return byHour;
    });
    const today = addDays(now, 0);
    const nowHour = new Date(now).getHours();
    for (let hour = 0; hour < 24; hour++) {
      grid.append(h('div', { class: 'ui-cal__hour', text: formatClock(new Date(2000, 0, 1, hour).getTime(), false) }));
      p.days.forEach((day, i) => {
        const entries = (rows[i].get(hour) ?? []).sort((a, b) => a.at - b.at);
        const state = day < today || (day === today && hour < nowHour) ? ' is-past' : day === today && hour === nowHour ? ' is-now' : '';
        grid.append(h('div', { class: `ui-cal__cell${state}` }, ...entries.map((e) => e.el)));
      });
    }
    return grid;
  }

  private monthGrid(p: Period, days: DayEntry[][], dense: Set<AgendaItem>, now: number): HTMLElement {
    const grid = h('div', { class: 'ui-cal ui-cal--month', role: 'group', tabIndex: -1, attrs: { 'aria-label': this.title('month', p) } });
    grid.append(...p.days.slice(0, 7).map((d) => h('div', { class: 'ui-cal__dayname', text: new Date(d).toLocaleDateString(undefined, { weekday: 'short' }) })));
    const month = new Date(this.anchor || now).getMonth();
    const today = addDays(now, 0);
    p.days.forEach((day, i) => {
      const d = new Date(day);
      // As de minutos em minutos por último: não tomam o lugar das que rodam uma vez.
      const list = [...days[i].filter((e) => !dense.has(e.item)), ...days[i].filter((e) => dense.has(e.item))];
      // O dia (ou o "+N") abre a semana dele, sem trocar a visão lembrada.
      const open = () => {
        this.view = 'week';
        this.anchor = ahead('week', day, Date.now()) ? day : 0;
        this.picked = null;
        this.draw();
        this.focusIn('.ui-cal');
      };
      const name = d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
      const cls = ['ui-cal__day', d.getMonth() !== month && 'is-other', day < today && 'is-past', day === today && 'is-today'].filter(Boolean).join(' ');
      grid.append(
        h(
          'div',
          { class: cls },
          h('button', { class: 'ui-cal__date', type: 'button', text: String(d.getDate()), attrs: { 'aria-label': tr('{0}: ver a semana', [name]) }, on: { click: open } }),
          ...list.slice(0, MONTH_MAX).map((e) => this.chip(e.item, e.times[0], e.times.length, !dense.has(e.item))),
          list.length > MONTH_MAX ? h('button', { class: 'ui-cal__more', type: 'button', text: tr('+{0} mais', [list.length - MONTH_MAX]), on: { click: open } }) : null,
        ),
      );
    });
    return grid;
  }

  /** Uma rotina no calendário: hora, título e quantas vezes; a cor é a do agente. */
  private chip(item: AgendaItem, at: number, count: number, withTime: boolean): HTMLButtonElement {
    const clock = formatClock(at, false);
    const b = h('button', {
      class: `ui-cal__ev${this.picked?.ref === item.ref ? ' is-picked' : ''}`,
      type: 'button',
      text: [withTime ? clock : '', item.title, count > 1 ? `×${count}` : ''].filter(Boolean).join(' '),
      title: [clock, item.title, item.agent].filter(Boolean).join(' · '),
      // O leitor de tela não liga o chip à coluna do dia: o dia vai no nome.
      attrs: { 'aria-label': [dayLabel(at, Date.now()), withTime ? clock : '', item.title, count > 1 ? `×${count}` : '', item.agent].filter(Boolean).join(', ') },
      on: {
        click: () => {
          this.picked = { ref: item.ref, at };
          this.draw();
          this.body.querySelector<HTMLElement>('.ui-agenda__detail')?.focus();
        },
      },
    });
    setStyleVar(b, '--ev-h', String(hue(item.agent ?? item.title)));
    return b;
  }

  /** Uma rotina com agente, repetição, última execução e "Rodar agora"; `at` = o horário clicado no calendário. */
  private row(item: AgendaItem, at?: number): HTMLElement {
    // O horário do cron é o do fuso da rotina; o próximo horário é mostrado na hora local.
    const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const text = cronText(item.cron);
    const repeat = text && item.timezone && item.timezone !== local ? `${text} (${item.timezone})` : text;
    const last = item.last ? (item.last.ok ? tr('última: ok em {0}', [formatDateTime(item.last.at)]) : tr('última: falhou em {0}', [formatDateTime(item.last.at)])) : '';
    const meta = [item.agent, repeat, item.paused ? tr('pausada') : '', last].filter(Boolean).join(' · ');
    // Só para quem opera a conta (o servidor confere de novo).
    const button = item.canRun ? h('button', { class: 'ui-link-btn', type: 'button', text: tr('Rodar agora') }) : null;
    // Dois cliques: rodar fora de hora não se desfaz (a lista redesenhada desarma).
    button?.addEventListener('click', () => {
      if (button.dataset.armed) return void this.run(item, button);
      button.dataset.armed = '1';
      button.textContent = tr('Confirmar: rodar agora');
    });
    return h(
      'div',
      { class: 'ui-inbox__item' },
      h('span', {
        class: 'ui-inbox__title',
        text:
          at !== undefined
            ? `${dayLabel(at, Date.now())}, ${formatClock(at, false)} · ${item.title}`
            : item.next !== undefined
              ? `${formatClock(item.next, false)} · ${item.title}`
              : item.title,
      }),
      meta ? h('span', { class: 'ui-inbox__meta', text: meta }) : null,
      button ? h('span', { class: 'ui-agenda__acts' }, button, h('button', { class: 'ui-link-btn', type: 'button', text: tr('Editar'), attrs: { 'aria-label': tr('Editar {0}', [item.title]) }, on: { click: () => this.edit(item) } })) : null,
    );
  }
}
