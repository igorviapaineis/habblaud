import { describe, expect, it } from 'vitest';
import { readCron, writeCron } from './routine-cron';

describe('routine-cron', () => {
  it('lê e escreve as quatro repetições sem mudar a expressão', () => {
    for (const cron of ['0 8 * * *', '30 9 * * 1-5', '5 18 * * 1,3,5', '0 7 15 * *']) expect(writeCron(readCron(cron)!)).toBe(cron);
    expect(readCron('0 8 * * 7,1')).toEqual({ hour: 8, minute: 0, every: 'week', days: [0, 1] });
  });

  it('não reconhece o que o editor não sabe mostrar', () => {
    for (const cron of [undefined, '', '* * * * *', '*/5 * * * *', '0 */2 * * *', '0 8 * 1 *', '0 8 1 * 1', '0 8 * * 1-3', '60 8 * * *', '0 24 * * *', '0 8 0 * *', '0 8 32 * *', '0 8 * *', '0 8 * * 8', '0 8,9 * * *'])
      expect(readCron(cron)).toBeUndefined();
  });
});
