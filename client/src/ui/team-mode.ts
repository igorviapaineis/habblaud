// Modo equipe (specs/008-equipe-ux-paperclip/): o que muda na moldura do escritório quando os personagens são agentes e
// pessoas do Paperclip. Os arquivos do upstream só chamam daqui; sem o modo equipe nada disto roda.
import { tr } from '../../../shared/i18n';
import type { AgentInfo } from '../../../shared/types';
import { access } from '../net/access';
import { isPresent, type Counters } from './model';

/** Pessoa da equipe no escritório (server/sources/paperclip/source.ts): o id vale para qualquer papel. */
export const isPerson = (a: Pick<AgentInfo, 'id'>): boolean => a.id.startsWith('person:');

/** Agente ou pessoa do Paperclip no modo equipe: sem sessão, terminal nem estatísticas do Claude Code. */
export const isPaperclip = (a: Pick<AgentInfo, 'id'>): boolean => !!access().team && (a.id.startsWith('paperclip:') || isPerson(a));

/** Como anunciar o personagem: o cargo no Paperclip ("Pessoa da equipe" para gente); undefined fora do modo equipe. */
export const teamRole = (a: Pick<AgentInfo, 'id' | 'role'>): string | undefined => (isPaperclip(a) && a.role ? a.role : undefined);

/** Dica da sala: no modo equipe o caminho é virtual (/paperclip/<id da empresa>/...) e não diz nada a quem lê. */
export const roomHint = (path: string): string => (access().team ? tr('Clique para ver a sala') : tr('{0}\nClique para ver a sala', [path]));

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
