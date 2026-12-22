// Criar e editar rotina dentro da janela da Agenda (modo equipe, specs/010-escritorio-decisao/). O formulário vive aqui
// até salvar ou ser descartado: fechar a janela não perde o que a pessoa escreveu. O servidor confere tudo de novo e só
// recebe o que mudou.
import { cronText } from '../../../shared/cron-text';
import { tr } from '../../../shared/i18n';
import { readCron, writeCron, type Repeat } from '../../../shared/routine-cron';
import type { AgendaItem, AgentInfo, RoutineForm } from '../../../shared/types';
import { nextRun } from './agenda-calendar';
import type { UiContext } from './context';
import { h, setHidden, setText } from './dom';
import { formatClock } from './format';
import { isPerson } from './team-mode';

const CLOCK =
  '<svg width="20" height="20" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path fill="currentColor" d="M2 0h1v1h4V0h1v1h2v9H0V1h2zM1 3v6h8V3zM2 4h2v2H2z"/></svg>';
const LOCK =
  '<svg width="20" height="20" viewBox="0 0 10 10" shape-rendering="crispEdges" aria-hidden="true" focusable="false"><path fill="currentColor" d="M3 0h4v1h1v3h1v6H1V4h1V1h1zM3 1v3h4V1zM4 6v2h2V6z"/></svg>';
const TITLE_MAX = 200;
const TEXT_MAX = 20_000;

/** Os agentes que a pessoa opera (o servidor só põe `team` neles), por nome; com `account`, só os daquela conta. */
export const operated = (agents: readonly AgentInfo[], account?: string): AgentInfo[] =>
  agents.filter((a) => a.id.startsWith('paperclip:') && !isPerson(a) && a.team && (!account || a.account === account)).sort((a, b) => a.name.localeCompare(b.name));

export interface Draft {
  title: string;
  text: string;
  agentId: string;
  active: boolean;
  /** null = sem horário escolhido (rotina que ainda não tem, ou horário que não se muda aqui). */
  cron: string | null;
}

/** O que mandar ao salvar: ao criar, tudo; ao editar, só o que a pessoa mudou. */
export function changes(before: Draft | null, now: Draft, timezone: string): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!before || now.title !== before.title) out.title = now.title;
  if (!before || now.text !== before.text) out.text = now.text;
  if (!before || now.agentId !== before.agentId) out.agentId = now.agentId;
  if (!before || now.active !== before.active) out.active = now.active;
  if (now.cron && now.cron !== before?.cron) out.schedule = { cron: now.cron, timezone };
  return out;
}

/** "amanhã, 23/12" ou "sexta-feira, 25/12". */
export function dayText(at: number, now: number): string {
  const d = new Date(at);
  const near = [tr('Hoje'), tr('Amanhã')].find((_, i) => new Date(now + i * 86_400_000).toDateString() === d.toDateString());
  return `${near?.toLowerCase() ?? d.toLocaleDateString(undefined, { weekday: 'long' })}, ${d.toLocaleDateString(undefined, { day: '2-digit', month: '2-digit' })}`;
}

const localZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const field = (label: string, input: HTMLElement) => h('label', { class: 'ui-routine__f' }, h('span', { text: label }), input);

export class RoutineEditor {
  readonly el: HTMLElement;
  readonly foot: HTMLElement;
  /** Salvou (com o aviso para a Agenda) ou desistiu (sem). */
  onDone?: (notice?: string) => void;
  private readonly item?: AgendaItem;
  private readonly draftId = crypto.randomUUID();
  private readonly form = h('form', { class: 'ui-routine', hidden: true });
  private readonly status = h('p', { class: 'ui-inbox__note', role: 'status' });
  private readonly title = h('input', { class: 'ui-inbox__filter', type: 'text', attrs: { maxlength: TITLE_MAX } });
  private readonly agent = h('select', { class: 'ui-inbox__filter' });
  private readonly text = h('textarea', { class: 'ui-inbox__input', attrs: { rows: 3, maxlength: TEXT_MAX } });
  private readonly time = h('input', { class: 'ui-inbox__filter', type: 'time', attrs: { value: '08:00' } });
  private readonly dom = h('input', { class: 'ui-inbox__filter', type: 'number', attrs: { min: 1, max: 31, value: 1 } });
  private readonly every = h('div', { class: 'ui-seg ui-routine__every', role: 'radiogroup' });
  private readonly week = h('div', { class: 'ui-routine__days', role: 'group', attrs: { 'aria-label': tr('Dias da semana') } });
  private readonly preview = h('span');
  private readonly on: HTMLButtonElement;
  private readonly save: HTMLButtonElement;
  private readonly leave: HTMLButtonElement[];
  private kind: Repeat['every'] | null = 'weekdays';
  private days = new Set<number>([1, 3, 5]);
  private timezone = localZone();
  /** Horário que não se muda aqui (vários, ou repetição que o editor não sabe mostrar). */
  private locked = false;
  private base?: string;
  private before: Draft | null = null;
  /** O formulário como abriu, para saber se há algo a perder. */
  private clean = '';
  private busy = false;

  constructor(
    private readonly ctx: UiContext,
    item?: AgendaItem,
  ) {
    this.item = item;
    this.on = h('button', { class: 'ui-switch', type: 'button', role: 'switch', attrs: { 'aria-checked': 'true', 'aria-label': tr('Ativa') }, on: { click: () => this.on.setAttribute('aria-checked', String(!this.active)) } }, h('span', { class: 'ui-switch__knob' }));
    this.save = h('button', { class: 'ui-btn ui-btn--accent', type: 'button', text: item ? tr('Salvar') : tr('Criar rotina'), on: { click: () => void this.submit() } });
    const back = h('button', { class: 'ui-link-btn', type: 'button', text: tr('Voltar para a agenda') });
    const cancel = h('button', { class: 'ui-btn', type: 'button', text: tr('Cancelar') });
    this.leave = [back, cancel];
    for (const b of this.leave) b.addEventListener('click', () => this.quit(b));
    this.foot = h('div', { class: 'ui-routine__foot' }, this.save, cancel, this.status);
    this.el = h('div', { class: 'ui-routine__page' }, h('div', { class: 'ui-inbox__nav' }, back), h('h3', { class: 'ui-routine__head', text: item ? tr('Editar rotina') : tr('Nova rotina') }), this.form);
    this.form.addEventListener('submit', (e) => (e.preventDefault(), void this.submit()));
    this.form.addEventListener('input', () => (setText(this.status, ''), this.touched()));
    this.form.addEventListener('click', () => this.touched());
    if (item) void this.open(item);
    else this.fill();
  }

  private get active(): boolean {
    return this.on.getAttribute('aria-checked') === 'true';
  }

  focus(): void {
    (this.form.hidden ? this.leave[0] : this.title).focus();
  }

  /** A rotina como está agora no Paperclip. */
  private async open(item: AgendaItem): Promise<void> {
    setText(this.status, tr('Carregando...'));
    this.save.disabled = true;
    try {
      const data = await this.call<RoutineForm>(`/api/team/agenda/${item.routine}`);
      this.save.disabled = false;
      setText(this.status, '');
      this.fill(data);
      // Só se a pessoa ficou esperando aqui: o foco não sai de outro lugar da página.
      if (this.leave.includes(document.activeElement as HTMLButtonElement)) this.title.focus();
    } catch (e) {
      setText(this.status, e instanceof Error ? e.message : String(e));
    }
  }

  private fill(r?: RoutineForm): void {
    const agents = operated(this.ctx.store.snapshot?.agents ?? [], this.item?.account);
    const room = (a: AgentInfo) => this.ctx.store.room(a.roomId)?.name;
    this.agent.replaceChildren(...agents.map((a) => h('option', { text: room(a) ? `${a.name} (${room(a)})` : a.name, attrs: { value: a.id } })));
    const known = agents.some((a) => a.id === r?.agentId);
    if (!known) this.agent.prepend(h('option', { text: r ? (r.agent ?? tr('Sem agente')) : tr('Escolha'), attrs: { value: '' } }));
    if (r) {
      this.base = r.base;
      this.title.value = r.title;
      this.title.readOnly = !!r.titleLocked;
      this.text.value = r.text;
      this.text.readOnly = !!r.textLocked;
      this.on.setAttribute('aria-checked', String(r.active));
      const only = r.schedules.length === 1 ? r.schedules[0] : undefined;
      const repeat = readCron(only?.cron);
      this.locked = r.schedules.length > 1 || (!!only && !repeat);
      this.timezone = only?.timezone ?? localZone();
      this.kind = repeat?.every ?? null;
      if (repeat) this.time.value = `${String(repeat.hour).padStart(2, '0')}:${String(repeat.minute).padStart(2, '0')}`;
      if (repeat?.every === 'week') this.days = new Set(repeat.days);
      if (repeat?.every === 'month') this.dom.value = String(repeat.day);
    }
    this.agent.value = known ? r!.agentId! : '';
    this.form.replaceChildren(
      h('div', { class: 'ui-routine__two' }, field(tr('Título'), this.title), field(tr('Agente'), this.agent)),
      ...(r?.titleLocked ? [this.box(LOCK, true, tr('Este título só muda no Paperclip: tem um trecho escondido por segurança. O resto pode mudar aqui.'))] : []),
      field(tr('O que fazer a cada vez'), this.text),
      ...(r?.textLocked ? [this.box(LOCK, true, tr('Estas instruções só mudam no Paperclip: têm um trecho escondido por segurança ou são longas demais. O resto pode mudar aqui.'))] : []),
      ...(this.locked ? [this.lockedSchedule(r!)] : this.schedule()),
      h('div', { class: 'ui-routine__on' }, this.on, h('span', {}, tr('Ativa'), h('small', { text: tr('Desligada, fica guardada e não roda.') }))),
    );
    this.form.hidden = false;
    this.before = r ? this.read() : null;
    this.drawSchedule();
    this.clean = JSON.stringify(this.read());
  }

  private box(icon: string, warn: boolean, text: string | HTMLElement): HTMLElement {
    const box = h('div', { class: `ui-routine__next${warn ? ' is-locked' : ''}` });
    box.innerHTML = icon;
    box.append(typeof text === 'string' ? h('span', { text }) : text);
    return box;
  }

  private lockedSchedule(r: RoutineForm): HTMLElement {
    const list = r.schedules.map((s) => {
      const text = cronText(s.cron) ?? tr('repetição especial');
      return s.timezone && s.timezone !== localZone() ? `${text} (${s.timezone})` : text;
    });
    const text =
      r.schedules.length > 1
        ? tr('Roda em {0} horários: {1}. Os horários desta rotina só mudam no Paperclip; o resto pode mudar aqui.', [r.schedules.length, list.join('; ')])
        : cronText(r.schedules[0].cron)
          ? tr('Repetição: {0}. Ela só muda no Paperclip; o resto pode mudar aqui.', [list[0]])
          : tr('Esta rotina tem uma repetição especial, que só muda no Paperclip; o resto pode mudar aqui.');
    return h('div', { class: 'ui-routine__f' }, h('span', { text: tr('Quando') }), this.box(LOCK, true, text));
  }

  private schedule(): HTMLElement[] {
    const kinds: [Repeat['every'], string][] = [
      ['day', tr('Todo dia')],
      ['weekdays', tr('Dias úteis')],
      ['week', tr('Dias da semana')],
      ['month', tr('Dia do mês')],
    ];
    this.every.setAttribute('aria-label', tr('Repete'));
    this.every.replaceChildren(...kinds.map(([v, text]) => h('button', { class: 'ui-seg__opt', type: 'button', role: 'radio', text, attrs: { 'data-v': v }, on: { click: () => ((this.kind = v), this.drawSchedule()) } })));
    // Segunda primeiro, como no desenho; 1 de janeiro de 2024 foi uma segunda-feira.
    this.week.replaceChildren(
      ...[1, 2, 3, 4, 5, 6, 0].map((d, i) => {
        const day = new Date(2024, 0, 1 + i);
        const toggle = () => {
          if (!this.days.delete(d)) this.days.add(d);
          this.drawSchedule();
        };
        return h('button', { class: 'ui-routine__day', type: 'button', text: day.toLocaleDateString(undefined, { weekday: 'short' }), attrs: { 'data-d': d, 'aria-label': day.toLocaleDateString(undefined, { weekday: 'long' }) }, on: { click: toggle } });
      }),
    );
    for (const input of [this.time, this.dom]) input.addEventListener('input', () => this.drawSchedule());
    return [
      h('div', { class: 'ui-routine__f' }, h('span', { text: tr('Repete') }), this.every),
      this.week,
      h('div', { class: 'ui-routine__when' }, h('div', { class: 'ui-routine__at' }, field(tr('Dia'), this.dom), field(tr('Horário'), this.time)), this.box(CLOCK, false, this.preview)),
    ];
  }

  /** A repetição escolhida; null = incompleta (ou horário que não se muda aqui). */
  private repeat(): Repeat | null {
    const m = /^(\d\d):(\d\d)/.exec(this.time.value);
    if (this.locked || !this.kind || !m) return null;
    const at = { hour: Number(m[1]), minute: Number(m[2]) };
    if (this.kind === 'week') return this.days.size ? { ...at, every: 'week', days: [...this.days] } : null;
    const day = Number(this.dom.value);
    if (this.kind === 'month') return Number.isInteger(day) && day >= 1 && day <= 31 ? { ...at, every: 'month', day } : null;
    return { ...at, every: this.kind };
  }

  private drawSchedule(): void {
    for (const b of this.every.children) b.setAttribute('aria-checked', String((b as HTMLElement).dataset.v === this.kind));
    for (const b of this.week.children) b.setAttribute('aria-pressed', String(this.days.has(Number((b as HTMLElement).dataset.d))));
    setHidden(this.week, this.kind !== 'week');
    setHidden(this.dom.parentElement ?? this.dom, this.kind !== 'month');
    const r = this.repeat();
    if (!r) return setText(this.preview, this.kind ? tr('confira os dias e o horário') : tr('Sem horário: escolha quando ela repete.'));
    const cron = writeCron(r);
    const other = this.timezone !== localZone();
    const next = nextRun(cron, other ? this.timezone : undefined, Date.now());
    const text = cronText(cron) ?? cron;
    this.preview.replaceChildren(
      other ? `${text} (${this.timezone})` : text,
      ...(next === undefined ? [] : [h('br'), tr('Próxima: {0}, às {1}', [dayText(next, Date.now()), formatClock(next, false)])]),
      ...(r.every === 'month' && r.day > 28 ? [h('br'), tr('Nos meses sem o dia {0}, não roda.', [r.day])] : []),
    );
  }

  private read(): Draft {
    const r = this.repeat();
    return { title: this.title.value.trim(), text: this.text.value.trim(), agentId: this.agent.value, active: this.active, cron: r ? writeCron(r) : null };
  }

  /** Há algo escrito que sair perderia? */
  private get dirty(): boolean {
    return !this.form.hidden && JSON.stringify(this.read()) !== this.clean;
  }

  /** Mexeu no formulário: o "descartar" armado não vale mais. */
  private touched(): void {
    for (const b of this.leave)
      if (b.dataset.armed) {
        delete b.dataset.armed;
        b.textContent = b.dataset.text!;
      }
  }

  /** Sair com algo escrito pede um segundo clique. */
  private quit(button: HTMLButtonElement): void {
    if (this.busy) return;
    if (!this.dirty || button.dataset.armed) return this.onDone?.();
    button.dataset.text ??= button.textContent ?? '';
    button.dataset.armed = '1';
    button.textContent = tr('Descartar o que escreveu');
  }

  private async call<T>(path: string, body?: unknown): Promise<T> {
    const failed = tr('o Paperclip não respondeu; confira lá antes de repetir');
    const res = await fetch(path, {
      credentials: 'same-origin',
      cache: 'no-store',
      ...(body ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
    }).catch(() => null);
    const data = (await res?.json().catch(() => null)) as (T & { error?: string }) | null | undefined;
    if (!res?.ok || !data) throw new Error(data?.error ?? failed);
    return data;
  }

  /** O que falta para salvar, com o campo a corrigir. */
  private missing(d: Draft): [string, HTMLElement] | undefined {
    if (!d.title) return [tr('dê um título à rotina (até {0} letras)', [TITLE_MAX]), this.title];
    if (!d.agentId && (!this.item || this.before?.agentId)) return [tr('escolha o agente da rotina'), this.agent];
    if (!d.cron && !this.locked && (!this.item || this.kind)) return [tr('confira os dias e o horário'), this.kind === 'month' ? this.dom : this.time];
    return undefined;
  }

  private async submit(): Promise<void> {
    if (this.busy || this.form.hidden || this.save.disabled) return;
    const now = this.read();
    const missing = this.missing(now);
    if (missing) {
      setText(this.status, missing[0]);
      return missing[1].focus();
    }
    const send = changes(this.before, now, this.timezone);
    if (!Object.keys(send).length) return this.onDone?.();
    this.busy = this.save.disabled = true;
    setText(this.status, tr('Salvando...'));
    try {
      await this.call(`/api/team/agenda${this.item ? `/${this.item.routine}` : ''}`, { draft: this.draftId, ...(this.base ? { base: this.base } : {}), ...send });
      this.busy = false;
      this.onDone?.(this.item ? tr('Rotina "{0}" salva.', [now.title]) : tr('Rotina "{0}" criada.', [now.title]));
    } catch (e) {
      // O que a pessoa escreveu fica; salvar de novo com o mesmo rascunho termina o que faltou, sem criar outra.
      setText(this.status, e instanceof Error ? e.message : String(e));
      this.ctx.announce(this.status.textContent ?? '');
    } finally {
      this.busy = this.save.disabled = false;
    }
  }
}
