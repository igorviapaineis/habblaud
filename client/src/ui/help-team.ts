// Ajuda do modo equipe (specs/008-equipe-ux-paperclip/): o escritório central ligado ao Paperclip. Só aparece com a
// classe is-team na raiz (styles.css, "modo equipe"), que também esconde as seções só do Claude Code e do Codex.
import { tr } from '../../../shared/i18n';
import { h } from './dom';

const list = (items: string[]) => h('ul', { class: 'ui-help__list' }, ...items.map((text) => h('li', { text })));

export function teamHelpSection(): HTMLElement {
  return h(
    'section',
    { class: 'ui-help__team' },
    h('p', {
      text: tr('Cada agente do Paperclip é um personagem, e as pessoas da equipe também aparecem no escritório. Quem está trabalhando fica na mesa; o status segue o que o Paperclip informa.'),
    }),
    h('h3', { text: tr('Pendências') }),
    list([
      tr('"Precisam de você", na barra do topo, conta o que espera por você no Paperclip: tarefas para revisar, aprovações e perguntas dos agentes. Clique para abrir a lista; o título da aba mostra o mesmo número.'),
      tr('Abra um item para ler a conversa da tarefa. Responda no campo de baixo (Ctrl+Enter, ou ⌘+Enter no Mac, envia) e anexe arquivos se precisar.'),
      tr('Para o agente agir, escreva no campo e clique em Enviar: numa revisão, a tarefa volta para ele com a sua mensagem. Aprovar também devolve a tarefa, com o seu ok: o agente termina o que faltar e a encerra. Com política de revisão no Paperclip, o botão é Aprovar e concluir e fecha a tarefa; numa tarefa sua, Concluir fecha direto. Esses botões não mandam o texto do campo e pedem um segundo clique. O que você faz aqui vai direto para o Paperclip.'),
      tr('Com as notificações do navegador ligadas (Configurações), uma pendência nova avisa mesmo com a aba em segundo plano.'),
    ]),
    h('h3', { text: tr('Recentes, Agenda, Mural e Equipe') }),
    list([
      tr('Recentes: as últimas tarefas concluídas pelos agentes.'),
      tr('Agenda: as próximas execuções das rotinas. "Rodar agora" pede um segundo clique e roda a rotina fora de hora.'),
      tr('Quem opera um agente cria rotinas em "Nova rotina" e muda as que existem em "Editar", ao lado de "Rodar agora".'),
      tr('Mural (só administradores): as metas, quantas tarefas há em cada situação e o que está travado. Também abre pela sala da Diretoria.'),
      tr('Equipe (só administradores): o que está aberto com cada pessoa.'),
    ]),
    h('h3', { text: tr('Cartão do agente') }),
    list([
      tr('Clique em um personagem para ver o cartão. "Ver execução" mostra o que o agente está fazendo na execução atual ou na última.'),
      tr('"Nova tarefa" cria uma tarefa no Paperclip atribuída àquele agente, em seu nome.'),
      tr('Administradores também podem pausar, retomar e cancelar a execução em andamento.'),
    ]),
    h('h3', { text: tr('Controles') }),
    list([
      tr('Arraste o escritório para mover a câmera e use a rolagem do mouse (ou pinça) para dar zoom.'),
      tr('Clique em um personagem ou sala para ver os detalhes; duplo clique aproxima a câmera.'),
      tr('Teclas: / busca, ? abre esta ajuda, O mostra o prédio inteiro, setas (ou W A S D) movem a câmera e + e − dão zoom.'),
    ]),
  );
}
