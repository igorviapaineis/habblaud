# Feature Specification: Escritório de decisão no modo equipe

**Feature Branch**: `feat/escritorio-decisao`
**Created**: 2026-12-22
**Status**: Draft
**Input**: o básico do dia a dia do Paperclip já está no escritório, mas a fila que espera a pessoa não aparece nele: a
lista de pendências não tem ordem, não diz de que agente é cada revisão, mostra tabelas e links crus, e o cenário não
mostra quem está esperando. O pedido é trabalhar a fila com menos cliques, dar vida útil ao escritório e trazer uma
visão da empresa e a edição das rotinas. Custos ficam fora.

## User Scenarios & Testing

### User Story 1 - Trabalhar a fila de decisão (Priority: P1)

A pessoa abre as pendências e encontra primeiro o que trava alguém. Cada linha diz de que agente é, dá para filtrar por
agente e, depois de decidir uma, a seguinte abre sozinha.

**Independent Test**: com perguntas, travadas, revisões e tarefas de datas misturadas, a ordem é a definida, o filtro
mostra só o agente escolhido e aprovar a primeira abre a segunda.

**Acceptance Scenarios**:

1. **Given** uma pergunta antiga e revisões mais novas, **When** a pessoa abre a lista, **Then** a pergunta vem antes, e
   em cada grupo a mais antiga vem primeiro.
2. **Given** uma revisão que hoje está com a pessoa, **When** ela vê a lista, **Then** a linha traz o agente que
   entregou, o mesmo que receberia um pedido de mudanças.
3. **Given** pendências de três agentes, **When** a pessoa escolhe um, **Then** a lista, a contagem do filtro e a
   "próxima" valem só para ele.
4. **Given** uma pendência aberta, **When** a pessoa aprova, responde, pede mudanças ou comenta com sucesso, **Then** a
   próxima da mesma ordem abre com o aviso do que foi enviado; na última, volta a lista.
5. **Given** uma pendência que a pessoa quer deixar para depois, **When** aperta "Próxima", **Then** a seguinte abre sem
   nada ser enviado.
6. **Given** um texto escrito e não enviado, **When** a pessoa aperta "Próxima", **Then** o escritório pede confirmação
   antes de descartar.

### User Story 2 - Ler a pendência sem abrir o Paperclip (Priority: P1)

A pessoa lê a descrição e os comentários formatados, em português, e só vê o atalho do Paperclip se ele servir para ela.

**Acceptance Scenarios**:

1. **Given** um comentário com tabela, **When** a pessoa abre a pendência, **Then** vê uma tabela.
2. **Given** um link interno para outra tarefa, **When** essa tarefa também é pendência dela, **Then** clicar abre a
   pendência ali; senão, aparece só o código da tarefa como texto.
3. **Given** um motivo que o Paperclip manda em inglês, **When** é um dos conhecidos, **Then** aparece no idioma da
   página; um desconhecido aparece como veio.
4. **Given** uma pessoa que não é administradora da conta, **When** abre a pendência, **Then** não vê "Abrir no
   Paperclip".

### User Story 3 - Ver no escritório quem espera por mim (Priority: P2)

A pessoa olha o escritório e vê a mão levantada dos agentes que esperam por ela e, na placa de cada sala, quantas
pendências há ali.

**Acceptance Scenarios**:

1. **Given** um agente parado com pendência da pessoa, **When** ela olha o escritório, **Then** ele está de mão
   levantada; clicar nele abre a pendência (ou a lista filtrada, se houver mais de uma).
2. **Given** o mesmo agente trabalhando, **When** ela olha, **Then** ele continua trabalhando e a quantidade aparece
   junto do nome.
3. **Given** duas pessoas com o escritório aberto, **When** só uma tem pendência com o agente, **Then** só ela vê a mão
   levantada.
4. **Given** uma sala com pendências, **When** a pessoa resolve todas, **Then** o número some da placa e as mãos abaixam.

### User Story 4 - Saber o que cada agente entregou e tem aberto (Priority: P2)

O balão de quem terminou diz o que foi entregue, e o cartão do agente mostra as tarefas abertas e a última entrega no
lugar de moedinhas e vitórias.

**Acceptance Scenarios**:

1. **Given** uma execução que termina bem numa tarefa concluída ou em revisão, **When** o agente para, **Then** o balão
   e o histórico dizem "Entregou: <tarefa>".
2. **Given** uma execução que termina sem tarefa ou com a tarefa ainda aberta, **When** o agente para, **Then** o texto
   é o de hoje.
3. **Given** o cartão de um agente que a pessoa vê, **When** ela o abre, **Then** vê as tarefas abertas dele e a última
   concluída, e não vê moedinhas, partidas nem extrato.

### User Story 5 - Ver a empresa num mural (Priority: P2)

Quem administra a conta abre o mural e vê as metas, quantas tarefas há em cada situação e o que está travado.

**Acceptance Scenarios**:

1. **Given** uma administradora, **When** abre o mural pelo topo ou pela sala da Diretoria, **Then** vê as metas ativas,
   as contagens por situação e as travadas, da mais antiga à mais nova, com o responsável.
2. **Given** uma pessoa que não administra nenhuma conta, **When** usa o escritório, **Then** não vê o mural, e um
   pedido direto a ele é recusado.
3. **Given** uma parte que não pôde ser lida, **When** o mural abre, **Then** as outras aparecem e a que falhou diz isso.

### User Story 6 - Criar e editar rotinas (Priority: P3)

Pela Agenda, a pessoa cria uma rotina ou muda uma existente: título, instruções, agente, repetição, horário e se está
ativa.

**Acceptance Scenarios**:

1. **Given** quem opera um agente, **When** preenche título, agente, dias e hora e salva, **Then** a rotina aparece na
   Agenda no horário escolhido.
2. **Given** a criação que falhou na metade, **When** a pessoa salva de novo, **Then** não nasce uma segunda rotina, e
   até lá a primeira fica pausada e visível.
3. **Given** uma rotina com mais de um horário, **When** a pessoa a edita, **Then** muda título, instruções, agente e
   situação; o horário fica bloqueado com o motivo.
4. **Given** uma repetição que o editor não sabe mostrar, **When** a pessoa edita outro campo, **Then** a repetição é
   preservada.
5. **Given** uma rotina que outra pessoa mudou enquanto o editor estava aberto, **When** a primeira salva, **Then** o
   escritório recusa e avisa, sem apagar o que ela escreveu.
6. **Given** uma rotina de agente em que a pessoa só vê, **When** abre a Agenda, **Then** não há criar nem editar para ele.

### Edge Cases

- Revisão sem agente conhecido: a linha fica sem agente, e o filtro a mostra em "Sem agente".
- Pendência resolvida por outro caminho enquanto a fila anda: a "próxima" pula a que sumiu.
- Agente com pendência que a pessoa não vê no escritório: nada é desenhado, e a pendência segue na lista.
- Pendência de tarefa pedida a outra pessoa: fica no fim da lista, sem mão levantada, e a "próxima" não passa por ela.
- Conta do Paperclip não ligada: sem mãos, sem números e com as mensagens de hoje.
- Horário inválido ou agente que deixou de existir ao salvar a rotina: recusa com motivo e texto preservado.
- Tela estreita: fila, mural e editor em uma coluna.

## Requirements

### Functional Requirements

- **FR-001**: As pendências vêm ordenadas em grupos: perguntas e travadas; revisões e demais itens; tarefas da pessoa;
  pedidos dela a outras pessoas. Em cada grupo, a mais antiga primeiro.
- **FR-002**: Cada pendência traz o agente quando ele é conhecido. Na revisão, é quem receberia o pedido de mudanças.
  Mostrar esse agente não muda quem vê nem quem pode agir no item.
- **FR-003**: Com pendências de mais de um agente, há um filtro por agente com a contagem de cada um.
- **FR-004**: Agir com sucesso abre a próxima pendência da ordem e do filtro; "Próxima" avança sem agir e confirma antes
  de descartar texto ou anexo.
- **FR-005**: Descrição e comentários mostram títulos, listas, tabelas, citações, código e links seguros; nada do texto
  vira marcação ativa.
- **FR-006**: Link interno do Paperclip abre a pendência correspondente ou vira o código da tarefa como texto.
- **FR-007**: Os motivos conhecidos aparecem no idioma da página; os desconhecidos, como vieram.
- **FR-008**: "Abrir no Paperclip" só aparece para quem administra a conta.
- **FR-009**: A mão levantada e o número na placa vêm da lista da própria pessoa e nunca entram no que é transmitido às
  outras.
- **FR-010**: Clicar no escritório num agente com pendência abre a pendência ou a lista filtrada.
- **FR-011**: O fim de uma execução com tarefa concluída ou em revisão é descrito como entrega, com o título.
- **FR-012**: O cartão de agente do Paperclip mostra tarefas abertas e última entrega, lidas com a chave da pessoa, e
  não mostra moedinhas, placar nem extrato.
- **FR-013**: O mural mostra metas, contagem por situação e travadas, só para quem administra a conta, conferido no
  servidor. Nenhum dado de custo ou orçamento é lido nem enviado.
- **FR-014**: Criar e editar rotina exige papel de operação sobre o agente atual e sobre o novo; cada gravação fica no
  registro de ações, e sem registro não há gravação.
- **FR-015**: Uma criação repetida não gera duas rotinas; a que ficou pela metade fica pausada e visível na Agenda.
- **FR-016**: Editar não desliga outros horários da rotina e recusa quando ela mudou desde a leitura.
- **FR-017**: Sem o modo equipe nada muda.

### Key Entities

- **Pendência**: o que já existe, mais o agente ligado a ela no escritório.
- **Trabalho do agente**: tarefas abertas (título, situação) e última concluída.
- **Mural**: metas (título, situação), contagem por situação e travadas (título, responsável, desde quando).
- **Rotina editável**: título, instruções, agente, repetição, fuso, situação e a versão lida.

## Success Criteria

- **SC-001**: Com 30 pendências, a pessoa chega à pergunta mais antiga sem rolar e decide duas seguidas sem voltar à lista.
- **SC-002**: Toda revisão cujo agente o Paperclip conhece mostra o agente na linha.
- **SC-003**: Nenhuma pendência com tabela ou link interno mostra marcação crua.
- **SC-004**: Olhando só o escritório, a pessoa diz quais salas têm algo esperando por ela.
- **SC-005**: Uma pessoa nunca recebe pendência, contagem ou mural de outra, conferido por teste automático.
- **SC-006**: Criar uma rotina de dias úteis leva menos de um minuto, e repetir o envio nunca cria duas.

## Assumptions

- As tarefas do Paperclip não têm campo de prazo: um prazo escrito no título não entra na ordem.
- Permissões, chaves pessoais e registro de ações são os já existentes; o Paperclip pode recusar uma gravação que o
  escritório permitiu, e a recusa aparece à pessoa.
- A sala da Diretoria é a que tem esse nome nos setores; sem ela, o mural abre só pelo topo.
- O mural e o editor de rotinas dependem de mockup aprovado antes de serem feitos.
- Fora do escopo: custos e orçamento, configuração de agentes, conectores, chaves, arquivar rotina, variáveis e gatilhos
  que não sejam de horário.
