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

/**
 * Diz ao navegador que o botão é o dono da janela: sem isso, clicar nele com ela aberta a fecha no toque e o clique abre
 * de novo. Quem abre e fecha continua sendo o clique do próprio botão, por isso o preventDefault.
 */
export function ownPopover(button: HTMLButtonElement, el: HTMLElement): void {
  button.popoverTargetElement = el;
  button.addEventListener('click', (e) => e.preventDefault());
}

/** Uma janela por vez: ao abrir, `el` fecha a ficha do agente ou da sala, que ficaria por baixo dela. */
export function closesCard(el: EventTarget, close: () => void): void {
  el.addEventListener('beforetoggle', (e) => {
    if ((e as ToggleEvent).newState === 'open') close();
  });
}

/** Janela presa embaixo do botão que a abriu, sem passar da borda esquerda da tela. */
export function placeUnder(el: HTMLElement, button: HTMLElement): void {
  const r = button.getBoundingClientRect();
  el.style.top = `${Math.round(r.bottom + 8)}px`;
  const right = Math.max(8, Math.round(innerWidth - r.right - 4));
  el.style.right = `${Math.min(right, Math.max(8, innerWidth - el.offsetWidth - 8))}px`;
}

/** Dica da sala: no modo equipe o caminho é virtual (/paperclip/<id da empresa>/...) e não diz nada a quem lê. */
export const roomHint = (path: string): string => (access().team ? tr('Clique para ver a sala') : tr('{0}\nClique para ver a sala', [path]));

/** Contadores do topo: pessoas fora de "agentes" e "trabalhando" (as pendências têm botão próprio). */
export function teamCounters(c: Counters, agents: readonly Pick<AgentInfo, 'id' | 'status'>[]): Counters {
  const out = { ...c };
  for (const a of agents) {
    if (!isPerson(a) || !isPresent(a)) continue;
    out.agents--;
    if (a.status === 'working') out.working--;
  }
  return out;
}
