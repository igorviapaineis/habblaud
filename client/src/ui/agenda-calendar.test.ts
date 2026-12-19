import { describe, expect, it } from 'vitest';
import { ahead, firstDay, parseCron, period, planned, shift, slots } from './agenda-calendar';

const Z = (iso: string) => Date.parse(iso);
const DAY = 86_400_000;

/** planned() com o cache de quartos de hora como a Agenda faz. */
function run(item: { cron?: string; timezone?: string; next?: number; paused?: boolean }, at: number, from: number, to: number): string[] {
  const cache = new Map<string, ReturnType<typeof slots>>();
  const wall = (tz: string | undefined) => {
    if (!cache.has(tz ?? '')) cache.set(tz ?? '', slots(tz, from, to));
    return cache.get(tz ?? '') ?? null;
  };
  return planned({ paused: false, ...item }, at, from, to, wall).map((t) => new Date(t).toISOString());
}

describe('parseCron', () => {
  it('recusa o que não entende', () => {
    for (const c of [undefined, '', '0 9 * *', '0 9 * * MON', '0 9 L * *', '61 * * * *', '0 9 * * 1#2', '*/0 * * * *']) expect(parseCron(c)).toBeNull();
  });
  it('7 é domingo e faixas com passo abrem', () => {
    expect([...parseCron('0 9 * * 7')!.dow]).toEqual([0]);
    expect([...parseCron('0 9 * * 1-5/2')!.dow]).toEqual([1, 3, 5]);
  });
});

describe('planned', () => {
  // Sábado, 19/12/2026, 12h UTC (9h em São Paulo).
  const at = Z('2026-12-19T12:00:00Z');

  it('dias úteis no fuso da rotina, do agora para a frente', () => {
    const next = Z('2026-12-21T11:00:00Z');
    expect(run({ cron: '0 8 * * 1-5', timezone: 'America/Sao_Paulo', next }, at, at, at + 7 * DAY)).toEqual(
      ['21', '22', '23', '24', '25'].map((d) => `2026-12-${d}T11:00:00.000Z`),
    );
  });

  it('dia do mês, como nas rotinas reais', () => {
    const next = Z('2027-01-01T12:00:00Z');
    expect(run({ cron: '0 9 1 * *', timezone: 'America/Sao_Paulo', next }, at, at, Z('2027-02-10T00:00:00Z'))).toEqual([
      '2027-01-01T12:00:00.000Z',
      '2027-02-01T12:00:00.000Z',
    ]);
  });

  it('fuso de meia hora', () => {
    const next = Z('2026-12-20T03:30:00Z');
    expect(run({ cron: '0 9 * * *', timezone: 'Asia/Kolkata', next }, at, at, at + 2 * DAY)).toEqual(['2026-12-20T03:30:00.000Z', '2026-12-21T03:30:00.000Z']);
  });

  it('dia do mês ou da semana quando os dois são restritos', () => {
    const from = Z('2026-12-28T00:00:00Z');
    expect(run({ cron: '0 9 1 * 1', timezone: 'UTC', next: Z('2026-12-28T09:00:00Z') }, from, from, from + 8 * DAY)).toEqual([
      '2026-12-28T09:00:00.000Z',
      '2027-01-01T09:00:00.000Z',
      '2027-01-04T09:00:00.000Z',
    ]);
  });

  it('a cada 15 minutos, na hora do navegador', () => {
    const from = new Date(2026, 11, 20, 10, 0).getTime();
    expect(run({ cron: '*/15 * * * *', next: from }, from - 60_000, from, from + 3_600_000)).toHaveLength(4);
  });

  it('sem conferir com o Paperclip, só o próximo horário', () => {
    const sat = Z('2026-12-26T11:00:00Z');
    // O próximo horário não casa com o cron (sábado num cron de dias úteis).
    expect(run({ cron: '0 8 * * 1-5', timezone: 'America/Sao_Paulo', next: sat }, at, at, at + 14 * DAY)).toEqual([new Date(sat).toISOString()]);
    // O cálculo poria uma execução antes do próximo horário informado.
    const mon = Z('2026-12-21T11:00:00Z');
    expect(run({ cron: '0 8 * * *', timezone: 'America/Sao_Paulo', next: mon }, at, at, at + 7 * DAY)).toEqual([new Date(mon).toISOString()]);
    // Cron que não entende e fuso inválido.
    expect(run({ cron: '0 8 * * MON', next: mon }, at, at, at + 7 * DAY)).toEqual([new Date(mon).toISOString()]);
    expect(run({ cron: '0 8 * * 1', timezone: 'Mars/Base', next: mon }, at, at, at + 7 * DAY)).toEqual([new Date(mon).toISOString()]);
    // Fora do período, nada.
    expect(run({ cron: '0 8 * * MON', next: mon }, at, at, at + DAY)).toEqual([]);
  });

  it('pausada ou sem horário fica fora da grade', () => {
    expect(run({ cron: '0 8 * * *', next: at + DAY, paused: true }, at, at, at + 7 * DAY)).toEqual([]);
    expect(run({ cron: '0 8 * * *' }, at, at, at + 7 * DAY)).toEqual([]);
  });
});

describe('period', () => {
  const sat = new Date(2026, 11, 19, 15, 0).getTime();

  it('semana: sete dias a partir do dia', () => {
    const week = period('week', sat, 1);
    expect(new Date(week.start)).toEqual(new Date(2026, 11, 19));
    expect(new Date(week.end)).toEqual(new Date(2026, 11, 26));
    expect(week.days).toHaveLength(7);
  });

  it('mês em semanas inteiras, a partir do primeiro dia do idioma', () => {
    expect(new Date(period('month', sat, 1).start)).toEqual(new Date(2026, 10, 30));
    const dec = period('month', sat, 0);
    expect(new Date(dec.start)).toEqual(new Date(2026, 10, 29));
    expect(new Date(dec.end)).toEqual(new Date(2027, 0, 3));
    expect(dec.days).toHaveLength(35);
  });

  it('anda por semana e por mês', () => {
    expect(new Date(shift('week', sat, 1))).toEqual(new Date(2026, 11, 26));
    expect(new Date(shift('month', sat, 1))).toEqual(new Date(2027, 0, 1));
    expect(new Date(shift('month', sat, -1))).toEqual(new Date(2026, 10, 1));
  });

  it('não volta para antes do período atual, nem quando o mês seguinte começa ainda neste mês', () => {
    const late = new Date(2026, 11, 29, 10, 0).getTime();
    const jan = shift('month', late, 1);
    expect(ahead('month', jan, late)).toBe(true);
    expect(ahead('month', shift('month', jan, -1), late)).toBe(false);
    expect(ahead('week', shift('week', late, 1), late)).toBe(true);
    expect(ahead('week', new Date(2026, 11, 29, 23, 0).getTime(), late)).toBe(false);
    expect(ahead('week', new Date(2026, 11, 20).getTime(), late)).toBe(false);
  });

  it('idioma inválido começa no domingo', () => {
    expect(firstDay('###')).toBe(0);
  });
});
