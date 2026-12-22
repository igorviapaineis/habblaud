// Calendário da Agenda (modo equipe, specs/009-agenda-calendario/): as execuções previstas de cada rotina, a partir do
// cron de cinco campos e do fuso dela, e as contas de semana e mês na hora local. Sem DOM, para os testes.

const MIN = 60_000;
const QUARTER = 15 * MIN;
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
/** ponytail: teto por rotina e período; um cron de minuto em minuto num mês dá ~60 mil horários. */
const CAP = 100_000;

interface Cron {
  min: Set<number>;
  hour: Set<number>;
  dom: Set<number>;
  month: Set<number>;
  dow: Set<number>;
  /** Dia do mês e da semana restritos (nenhum começa com `*`): vale um ou outro, como no cron clássico. */
  either: boolean;
}

/** Um campo do cron: `*`, número, faixa, lista e passo (`*\/15`, `1-5/2`); null = fora disso (nomes, `L`, `#`...). */
function field(text: string, lo: number, hi: number): Set<number> | null {
  const out = new Set<number>();
  for (const part of text.split(',')) {
    const m = /^(?:(\*)|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/.exec(part);
    if (!m) return null;
    const step = m[4] === undefined ? 1 : Number(m[4]);
    const a = m[1] ? lo : Number(m[2]);
    const b = m[1] ? hi : m[3] !== undefined ? Number(m[3]) : m[4] !== undefined ? hi : a;
    if (!step || a < lo || b > hi || a > b) return null;
    for (let v = a; v <= b; v += step) out.add(v);
  }
  return out;
}

export function parseCron(cron: string | undefined): Cron | null {
  const f = cron?.trim().split(/\s+/);
  if (f?.length !== 5) return null;
  const [min, hour, dom, month, dow] = [field(f[0], 0, 59), field(f[1], 0, 23), field(f[2], 1, 31), field(f[3], 1, 12), field(f[4], 0, 7)];
  if (!min || !hour || !dom || !month || !dow) return null;
  if (dow.delete(7)) dow.add(0); // 7 também é domingo
  return { min, hour, dom, month, dow, either: !f[2].startsWith('*') && !f[4].startsWith('*') };
}

/** O relógio de parede de um quarto de hora: mês, dia, hora, minuto e dia da semana (0 = domingo). */
export interface Slot {
  t: number;
  mo: number;
  d: number;
  h: number;
  mi: number;
  w: number;
}

/** O relógio de parede de cada quarto de hora de [from, to) no fuso (sem fuso, o do navegador); null = fuso inválido. */
export function slots(tz: string | undefined, from: number, to: number): Slot[] | null {
  let read: (t: number) => Slot;
  if (!tz) {
    read = (t) => {
      const x = new Date(t);
      return { t, mo: x.getMonth() + 1, d: x.getDate(), h: x.getHours(), mi: x.getMinutes(), w: x.getDay() };
    };
  } else {
    let f: Intl.DateTimeFormat;
    try {
      f = new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', weekday: 'short' });
    } catch {
      return null;
    }
    read = (t) => {
      const p: Record<string, string> = {};
      for (const x of f.formatToParts(t)) p[x.type] = x.value;
      return { t, mo: Number(p.month), d: Number(p.day), h: Number(p.hour) % 24, mi: Number(p.minute), w: WEEKDAYS.indexOf(p.weekday) };
    };
  }
  const out: Slot[] = [];
  for (let t = Math.floor(from / QUARTER) * QUARTER; t < to; t += QUARTER) out.push(read(t));
  return out;
}

function onDay(c: Cron, s: Slot): boolean {
  if (!c.hour.has(s.h) || !c.month.has(s.mo)) return false;
  return c.either ? c.dom.has(s.d) || c.dow.has(s.w) : c.dom.has(s.d) && c.dow.has(s.w);
}

/**
 * As execuções de uma rotina em [from, to), do cron e do fuso dela. O próximo horário que o Paperclip informa é a
 * referência: se o cron não for entendido, se esse horário não casar com ele ou se o cálculo puser uma execução antes
 * dele (depois de `at`, a hora da leitura), só ele vale. `wall` dá os quartos de hora do período por fuso (com cache).
 */
export function planned(
  item: { cron?: string; timezone?: string; next?: number; paused: boolean },
  at: number,
  from: number,
  to: number,
  wall: (tz: string | undefined) => Slot[] | null,
): number[] {
  const { next } = item;
  if (item.paused || next === undefined) return [];
  const only = next >= from && next < to ? [next] : [];
  const c = parseCron(item.cron);
  const own = c && slots(item.timezone, next, next + 1)?.[0];
  if (!c || !own || !onDay(c, own) || !c.min.has(own.mi + (next - own.t) / MIN)) return only;
  const all = wall(item.timezone);
  if (!all) return only;
  const out: number[] = [];
  for (const s of all) {
    if (!onDay(c, s)) continue;
    for (let m = s.mi; m < s.mi + 15; m++) {
      const t = s.t + (m - s.mi) * MIN;
      if (!c.min.has(m) || t < from || t >= to) continue;
      if (t > at && t < next) return only;
      out.push(t);
      if (out.length >= CAP) return out;
    }
  }
  return out;
}

/** A primeira execução depois de `now`, para a prévia do editor; undefined = nenhuma nos próximos dois meses. */
export function nextRun(cron: string, timezone: string | undefined, now: number): number | undefined {
  const c = parseCron(cron);
  // Um dia por vez: quase sempre a próxima está nos primeiros.
  for (let d = 0; c && d < 63; d++) {
    for (const s of slots(timezone, now + d * 1440 * MIN, now + (d + 1) * 1440 * MIN) ?? []) {
      if (!onDay(c, s)) continue;
      for (let m = s.mi; m < s.mi + 15; m++) if (c.min.has(m) && s.t + (m - s.mi) * MIN > now) return s.t + (m - s.mi) * MIN;
    }
  }
  return undefined;
}

export type CalendarView = 'week' | 'month';

/** Meia-noite (hora local) do dia de `t` mais `n` dias; o setDate atravessa o horário de verão sem errar o dia. */
export function addDays(t: number, n: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + n);
  return d.getTime();
}

/** Início da semana de `t` (hora local), com `first` = primeiro dia da semana (0 = domingo). */
export function weekStart(t: number, first: number): number {
  return addDays(t, -((new Date(t).getDay() - first + 7) % 7));
}

/**
 * Sete dias a partir do dia de `t` (a agenda só olha para a frente: semana de calendário num sábado seria quase toda
 * passado) ou o mês de `t` em semanas inteiras: [start, end) e o início de cada dia.
 */
export function period(view: CalendarView, t: number, first: number): { start: number; end: number; days: number[] } {
  const d = new Date(t);
  const start = view === 'week' ? addDays(t, 0) : weekStart(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), first);
  const end = view === 'week' ? addDays(start, 7) : addDays(weekStart(new Date(d.getFullYear(), d.getMonth() + 1, 0).getTime(), first), 7);
  const days: number[] = [];
  for (let x = start; x < end; x = addDays(x, 1)) days.push(x);
  return { start, end, days };
}

/** `n` semanas ou meses à frente (negativo: atrás), a partir de `t`. */
export function shift(view: CalendarView, t: number, n: number): number {
  if (view === 'week') return addDays(t, 7 * n);
  const d = new Date(t);
  return new Date(d.getFullYear(), d.getMonth() + n, 1).getTime();
}

/** Se a semana ou o mês de `t` vem depois do atual (o de `now`). Se não vem, a agenda fica no atual: não há passado. */
export function ahead(view: CalendarView, t: number, now: number): boolean {
  if (view === 'week') return addDays(t, 0) > addDays(now, 0);
  const a = new Date(t);
  const b = new Date(now);
  return a.getFullYear() * 12 + a.getMonth() > b.getFullYear() * 12 + b.getMonth();
}

/** Primeiro dia da semana no idioma (0 = domingo); sem a informação no navegador, domingo. */
export function firstDay(lang: string): number {
  try {
    const l = new Intl.Locale(lang) as Intl.Locale & { getWeekInfo?: () => { firstDay: number }; weekInfo?: { firstDay: number } };
    return ((l.getWeekInfo?.() ?? l.weekInfo)?.firstDay ?? 7) % 7;
  } catch {
    return 0;
  }
}
