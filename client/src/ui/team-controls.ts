// Modo equipe: pedir trabalho novo e (admin) pausar, retomar ou cancelar a execução de um agente do Paperclip.
// Só aparece para quem tem papel na conta do agente (AgentInfo.team, posto pelo servidor, que confere de novo).
import type { AgentInfo } from '../../../shared/types';
import { tr } from '../../../shared/i18n';
import { h, holdReload, setHidden, setText } from './dom';

export class TeamControls {
  readonly el: HTMLElement;
  private agentId = '';
  private busy = false;
  private run?: string;
  private form: HTMLFormElement;
  private title: HTMLInputElement;
  private description: HTMLTextAreaElement;
  private create: HTMLButtonElement;
  private pause: HTMLButtonElement;
  private resume: HTMLButtonElement;
  private cancel: HTMLButtonElement;
  private status: HTMLElement;
  private note: HTMLElement;
  /** "Cancelar execução" já clicado uma vez. */
  private armed = false;

  constructor() {
    this.title = h('input', { class: 'ui-perm__reason ui-work__title', type: 'text', attrs: { maxlength: 200, placeholder: tr('O que fazer (título da tarefa)'), 'aria-label': tr('O que fazer (título da tarefa)') } });
    this.description = h('textarea', { class: 'ui-perm__reason', attrs: { rows: 2, maxlength: 4000, placeholder: tr('Detalhes, contexto, links (opcional)'), 'aria-label': tr('Detalhes, contexto, links (opcional)') } });
    this.create = h('button', { class: 'ui-btn', type: 'submit' }, tr('Criar tarefa no Paperclip'));
    this.note = h('p', { class: 'ui-msg__tip' });
    const form = (this.form = h('form', { class: 'ui-work__form' }, this.title, this.description, this.create, this.note));
    holdReload(() => !!(this.title.value.trim() || this.description.value.trim()));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const title = this.title.value.trim();
      if (!title) return this.title.focus();
      const description = this.description.value.trim();
      const id = this.agentId;
      void this.post('issues', { title, description }, tr('Tarefa criada.'), () => {
        // Só limpa o que foi mandado: outro agente ou texto novo ficam.
        if (id === this.agentId && this.title.value.trim() === title && this.description.value.trim() === description) form.reset();
      });
    });
    this.pause = h('button', { class: 'ui-btn', type: 'button', on: { click: () => void this.post('pause', {}, tr('Agente pausado.')) } }, tr('Pausar'));
    this.resume = h('button', { class: 'ui-btn', type: 'button', on: { click: () => void this.post('resume', {}, tr('Agente retomado.')) } }, tr('Retomar'));
    // Dois cliques, como "Aprovar" nas pendências: o primeiro arma, o segundo cancela a execução que estava na tela.
    this.cancel = h(
      'button',
      {
        class: 'ui-btn',
        type: 'button',
        on: {
          click: () => {
            if (!this.armed) {
              this.armed = true;
              setText(this.cancel, tr('Confirmar cancelamento'));
              return;
            }
            this.disarm();
            void this.post('cancel', { run: this.run }, tr('Execução cancelada.'));
          },
        },
      },
      tr('Cancelar execução'),
    );
    this.status = h('p', { class: 'ui-msg__tip', attrs: { role: 'status' }, hidden: true });
    this.el = h('div', { class: 'ui-work' }, form, h('div', { class: 'ui-perm__actions' }, this.pause, this.resume, this.cancel), this.status);
  }

  /** false = sem nada para mostrar (quem chama esconde a seção). */
  render(agent: AgentInfo | undefined): boolean {
    const team = agent?.team;
    if (!agent || !team) return false;
    if (agent.id !== this.agentId) {
      this.agentId = agent.id;
      this.title.value = this.description.value = '';
      this.say('');
      this.disarm();
    }
    // A execução mudou ou acabou: o clique armado não vale para a próxima.
    if (team.run !== this.run || !team.running) this.disarm();
    setText(this.note, tr('Vai para o Paperclip atribuída a {0}, criada por você.', [agent.name]));
    const admin = team.role === 'admin';
    this.run = team.run;
    setHidden(this.form, team.paused);
    // Pessoa da equipe: só tarefa nova.
    setHidden(this.pause, !admin || team.paused || !!team.person);
    setHidden(this.resume, !admin || !team.paused || !!team.person);
    setHidden(this.cancel, !admin || !team.running || !!team.person);
    return true;
  }

  private disarm(): void {
    this.armed = false;
    setText(this.cancel, tr('Cancelar execução'));
  }

  private say(text: string): void {
    setHidden(this.status, !text);
    setText(this.status, text);
  }

  private async post(action: string, body: object, done: string, after?: () => void): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const id = this.agentId;
    this.say(action === 'issues' ? tr('Criando a tarefa…') : tr('Enviando...'));
    let message = done;
    try {
      const res = await fetch(`/api/team/agents/${encodeURIComponent(id)}/${action}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      if (res.ok) after?.();
      else message = ((await res.json().catch(() => undefined)) as { error?: string } | undefined)?.error ?? tr('erro {0}', [res.status]);
    } catch {
      message = tr('Não foi possível falar com o Habblaud.');
    }
    this.busy = false;
    if (id === this.agentId) this.say(message);
  }
}
