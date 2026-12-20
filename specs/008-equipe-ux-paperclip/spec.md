# Feature Specification: escritório da equipe com a cara do Paperclip

**Feature Branch**: `fix/equipe-ux-critica`
**Created**: 2026-12-19
**Status**: Draft
**Input**: a crítica de design do escritório da equipe (18/40) mostrou que o trabalho principal (ler a entrega do agente
e responder) mora num painel estreito, e que a moldura (topo, cartão do agente, Ajuda, Configurações) ainda fala do
Claude Code. Este pacote ajusta a experiência do modo equipe sem mudar o escritório do upstream.

## User Scenarios & Testing

### User Story 1 - Ler e responder uma tarefa (Priority: P1)

A pessoa abre uma pendência, lê o que o agente entregou e responde (aprova, pede mudanças ou comenta) sem rolar o
painel inteiro para achar o campo de resposta.

**Independent Test**: com uma pendência de revisão com pedido longo e vários comentários, a pessoa vê o título e o
fechar o tempo todo, chega ao último comentário do agente ao abrir e escreve a resposta com o campo à vista.

**Acceptance Scenarios**:

1. **Given** uma pendência aberta, **When** a pessoa rola a conversa, **Then** o título, o "Voltar", o fechar e o campo
   de resposta continuam à vista.
2. **Given** uma tarefa com comentários, **When** abre, **Then** o pedido original vem recolhido e a conversa começa
   no último comentário.
3. **Given** texto no campo, **When** a pessoa aperta Ctrl+Enter (⌘+Enter no Mac), **Then** o texto vai como o botão
   "Enviar" mandaria; o atalho nunca aprova.
4. **Given** uma lista numerada ou um endereço solto no texto do agente, **When** aparece, **Then** os números ficam
   visíveis e o endereço abre em outra aba.
5. **Given** um anexo a mandar, **When** a pessoa escolhe, **Then** o botão segue o visual do escritório e a lista do
   que foi escolhido aparece com "Tirar".

### User Story 2 - Saber o que espera por mim (Priority: P1)

O topo diz quantas pendências esperam a pessoa e leva até elas; a aba e o navegador avisam quando chega uma nova.

**Acceptance Scenarios**:

1. **Given** 21 pendências, **When** a pessoa olha o topo, **Then** vê "21 precisam de você", e clicar abre a lista.
2. **Given** uma pendência nova com a aba em segundo plano e as notificações ligadas, **When** a lista é relida,
   **Then** o navegador avisa uma vez por item novo; a primeira leitura não avisa.
3. **Given** o modo equipe, **When** o topo aparece, **Then** não há contador de subagentes nem cartões de uso, e
   pessoas não contam como agentes nem como "trabalhando".

### User Story 3 - Cartão do agente e da pessoa (Priority: P2)

O cartão mostra o que importa no Paperclip (cargo, agora, execução, nova tarefa, pausar) sem as seções de sessão do
Claude Code; o cartão de pessoa não oferece terminal nem "Dispensar".

### User Story 4 - Textos e dados do Paperclip (Priority: P2)

Nada de caminho com o id da empresa, linhas de sistema em inglês ou mensagem fora de contexto; ações que não se
desfazem (cancelar execução, rodar rotina agora) pedem um segundo clique.

### User Story 5 - Ajuda e Configurações do modo equipe (Priority: P3)

A Ajuda explica Pendências, Recentes, Agenda, Equipe e o cartão do agente; as Configurações não mostram o que não vale
atrás do Cloudflare Access.

### Edge Cases

- Sem conta do Paperclip ligada: o contador não mostra número (não há lista) e nada avisa.
- Muitas pendências novas de uma vez: um aviso por item, no máximo 5 por leitura.
- Execução cujo registro sumiu do Paperclip: a janela diz isso, sem a mensagem das pendências.
- Tela de celular: o campo de resposta continua fixo embaixo, com a conversa rolando acima.

## Requirements

- **FR-001**: No detalhe de uma pendência, o painel fica largo (até 760 px) e da altura da tela; cabeçalho e campo de
  resposta fixos, a conversa rola entre eles.
- **FR-002**: Com comentários, o pedido original vem recolhido ("Pedido") e a conversa abre no último comentário.
- **FR-003**: Um só botão manda o texto: "Enviar para <agente>" na revisão (devolve a tarefa ao agente com a
  mensagem, o antigo "Pedir mudanças"; ali um comentário ficaria parado esperando a pessoa) e "Enviar" nos outros
  casos (comentário). Ctrl/⌘+Enter faz o mesmo. Com texto ou anexo no campo, "Aprovar e concluir"/"Concluir" fica
  desligado com o aviso de que não envia o texto, e "Enviar" passa a ser o botão principal (decisão de 2026-12-19:
  todos aprovavam com o texto escrito, e o agente nunca lia).
- **FR-003a**: Na revisão sem política de execução, "Aprovar" devolve a tarefa ao agente com um comentário de aprovação
  (status `todo`, atribuída ao agente), e ele termina o que faltar e a encerra: quem fecha a tarefa é o agente
  (decisão de 2026-12-19; os agentes da Controled têm a regra nas instruções). Com política de execução pendente,
  "Aprovar e concluir" segue concluindo, que o Paperclip registra como a aprovação da etapa. Numa tarefa da própria
  pessoa, "Concluir" fecha direto.
- **FR-004**: Listas numeradas mostram os números (inclusive a partir do número do texto) e endereços http(s) soltos
  viram link.
- **FR-005**: No modo equipe, "precisam de você" conta as pendências da pessoa e abre a lista; o título da aba leva o
  mesmo número; pendência nova (pelo item, não pelo total) dispara o aviso do navegador e o som, como um pedido do
  Claude Code. Com a aba em segundo plano a lista é relida a cada 3 minutos.
- **FR-006**: No modo equipe, saem do topo o contador de subagentes, os cartões de uso e o Histórico; pessoas saem de
  "agentes" e "trabalhando".
- **FR-007**: No modo equipe, o cartão do agente esconde Subagentes, Linha do tempo e Estatísticas e põe a vida social
  no fim; o cartão de pessoa esconde terminal e "Dispensar" e a lista lateral a anuncia como pessoa da equipe.
- **FR-008**: No modo equipe, o caminho da sala não aparece; a execução esconde as notas de sistema e traduz o resultado
  conhecido; registro indisponível tem mensagem própria.
- **FR-009**: Criar tarefa diz "Criando a tarefa…"; Pausar, Retomar e Cancelar sem glifos; Cancelar execução e Rodar
  agora pedem um segundo clique.
- **FR-010**: A Ajuda tem uma seção do modo equipe e esconde as seções só do Claude Code e do Codex; as Configurações
  escondem "Avisos de limite de uso" e "Acesso pelo celular" no modo equipe.
- **FR-011**: Sem o modo equipe, o escritório continua como o do upstream.

## Success Criteria

- **SC-001**: Responder uma pendência não exige rolar até o fim da conversa.
- **SC-002**: O número de pendências aparece no topo e no título da aba, e uma pendência nova avisa a pessoa mesmo com
  a aba em segundo plano.
- **SC-003**: Nenhum texto do modo equipe cita terminal, subagente, sessão ou instalação de plugin.

## Assumptions

- Fora deste pacote (pedem leitura nova no servidor, com o filtro da ACL): tarefas abertas, última execução e custo
  por agente no cartão; abrir a conversa a partir de "Agora".
- "Modo demonstração" já some no modo equipe (o acesso é remoto).
