// As repetições que o editor de rotina do escritório sabe escrever (specs/010-escritorio-decisao/): todo dia, dias úteis,
// dias da semana ou dia do mês, sempre num horário fixo. A página usa para montar o formulário e o servidor, para aceitar
// só isto: nada que rode de minuto em minuto sai daqui.
export type Repeat = { hour: number; minute: number } & ({ every: 'day' | 'weekdays' } | { every: 'week'; days: number[] } | { every: 'month'; day: number });

const whole = (v: string, max: number): number | undefined => (/^\d{1,2}$/.test(v) && Number(v) <= max ? Number(v) : undefined);

/** A expressão cron como repetição; undefined = formato que o editor não sabe mostrar (a rotina o mantém). */
export function readCron(cron: string | undefined): Repeat | undefined {
  const f = cron?.trim().split(/\s+/);
  if (!f || f.length !== 5 || f[3] !== '*') return undefined;
  const minute = whole(f[0], 59);
  const hour = whole(f[1], 23);
  if (minute === undefined || hour === undefined) return undefined;
  const [, , dom, , dow] = f;
  if (dom !== '*') {
    const day = whole(dom, 31);
    return day && dow === '*' ? { hour, minute, every: 'month', day } : undefined;
  }
  if (dow === '*') return { hour, minute, every: 'day' };
  if (dow === '1-5') return { hour, minute, every: 'weekdays' };
  // 7 também é domingo.
  if (!/^[0-7](,[0-7])*$/.test(dow)) return undefined;
  return { hour, minute, every: 'week', days: [...new Set(dow.split(',').map((d) => Number(d) % 7))].sort() };
}

export function writeCron(r: Repeat): string {
  const at = `${r.minute} ${r.hour}`;
  if (r.every === 'month') return `${at} ${r.day} * *`;
  if (r.every === 'week') return `${at} * * ${[...r.days].sort().join(',')}`;
  return `${at} * * ${r.every === 'day' ? '*' : '1-5'}`;
}
