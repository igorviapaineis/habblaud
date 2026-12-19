// Modo equipe (specs/008-equipe-ux-paperclip/): o que muda na moldura do escritório quando os personagens são agentes e
// pessoas do Paperclip. Os arquivos do upstream só chamam daqui; sem o modo equipe nada disto roda.
import type { AgentInfo } from '../../../shared/types';
import { isPresent, type Counters } from './model';

/** Pessoa da equipe no escritório (server/sources/paperclip/source.ts): o id vale para qualquer papel. */
export const isPerson = (a: Pick<AgentInfo, 'id'>): boolean => a.id.startsWith('person:');

/** Contadores do topo: pessoas fora de "agentes" e "trabalhando"; "precisam de você" são as pendências da pessoa. */
export function teamCounters(c: Counters, agents: readonly Pick<AgentInfo, 'id' | 'status'>[], pending: number | null): Counters {
  const out = { ...c, waiting: pending ?? 0 };
  for (const a of agents) {
    if (!isPerson(a) || !isPresent(a)) continue;
    out.agents--;
    if (a.status === 'working') out.working--;
  }
  return out;
}
