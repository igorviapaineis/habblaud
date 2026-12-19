# Feature Specification: Agenda do modo equipe como calendário

**Feature Branch**: `feat/agenda-calendario`
**Created**: 2026-12-19
**Status**: Draft
**Input**: a Agenda do modo equipe é uma lista por dia num painel estreito. Com dezenas de rotinas (semanais, de dias
úteis, de um dia do mês), fica difícil ver a semana ou o mês de relance. O pedido é abrir a Agenda como uma agenda de
calendário, com visão semanal e mensal.

## User Scenarios & Testing

### User Story 1 - Ver a semana (Priority: P1)

A pessoa abre a Agenda e vê a semana em sete colunas, com as horas do dia, e em cada horário as rotinas que vão rodar.

**Independent Test**: com rotinas de dias úteis, de segunda-feira e diárias, a semana mostra cada uma nos dias e
horários certos, na hora local da pessoa.

**Acceptance Scenarios**:

1. **Given** uma rotina "dias úteis às 8h", **When** a pessoa abre a semana (os próximos sete dias), **Then** ela
   aparece às 8h nos dias úteis, a partir de agora.
2. **Given** a semana atual, **When** a pessoa avança ou volta uma semana ou aperta "Hoje", **Then** a grade muda de
   semana; não dá para voltar a semanas que já passaram.
3. **Given** horários que já passaram hoje, **When** a pessoa olha a semana, **Then** eles não aparecem como
   execuções previstas.

### User Story 2 - Ver o mês (Priority: P1)

A pessoa troca para o mês e vê a grade do mês com as rotinas de cada dia.

**Acceptance Scenarios**:

1. **Given** rotinas no dia 1 e no dia 5 de cada mês, **When** a pessoa abre o mês, **Then** elas aparecem nesses dias.
2. **Given** um dia com mais rotinas do que cabem, **When** a pessoa olha o mês, **Then** vê algumas e "+N"; clicar
   leva à semana desse dia.

### User Story 3 - Agir numa rotina pelo calendário (Priority: P2)

A pessoa clica numa rotina do calendário e vê o detalhe: agente, como se repete, última execução e "Rodar agora".

**Acceptance Scenarios**:

1. **Given** uma rotina que a pessoa pode operar, **When** clica nela e confirma "Rodar agora" com o segundo clique,
   **Then** a rotina roda, como na lista.
2. **Given** uma rotina de um agente em que a pessoa só vê, **When** clica, **Then** o detalhe aparece sem "Rodar
   agora".

### Edge Cases

- Rotina pausada ou sem horário: fica numa seção à parte, fora da grade.
- Expressão de repetição que o escritório não entende, ou cálculo que não bate com o próximo horário informado pelo
  Paperclip: só o próximo horário informado aparece na grade.
- Rotina muito frequente (a cada poucos minutos): uma entrada por dia, com a quantidade, em vez de dezenas.
- Fuso da rotina diferente do da pessoa: a grade mostra a hora local.
- Tela estreita (celular): continua a lista por dia.
- Conta do Paperclip não ligada, sem rotinas ou erro de leitura: as mesmas mensagens da lista.

## Requirements

### Functional Requirements

- **FR-001**: A Agenda tem três visões, Lista, Semana e Mês, com anterior, próximo e "Hoje" na semana e no mês.
- **FR-002**: As execuções previstas vêm da expressão de repetição e do fuso de cada rotina, só do agora para a frente;
  o próximo horário informado pelo Paperclip é a referência e, se o cálculo não bater ou a expressão não for entendida,
  só ele aparece.
- **FR-003**: Na semana, cada execução fica no dia e na hora local; execuções da mesma rotina na mesma hora viram uma
  entrada com a quantidade, e uma rotina que roda mais de 24 vezes no dia vira uma entrada no topo do dia.
- **FR-004**: No mês, cada dia mostra até três rotinas e "+N"; clicar no dia ou no "+N" abre a semana desse dia.
- **FR-005**: Clicar numa rotina do calendário mostra o detalhe da lista (agente, repetição, última execução) e "Rodar
  agora" com o segundo clique, só para quem pode operar.
- **FR-006**: Pausadas e sem horário ficam numa seção à parte em todas as visões.
- **FR-007**: A visão escolhida é lembrada no navegador; na tela estreita fica sempre a lista.
- **FR-008**: Não dá para voltar a semanas ou meses que já passaram.
- **FR-009**: Sem o modo equipe nada muda; a Agenda continua só lendo do Paperclip e só rodando rotinas com
  confirmação.

### Key Entities

- **Rotina**: título, agente, conta, expressão de repetição e fuso, próximo horário, pausada, última execução e se a
  pessoa pode rodá-la (o que a lista já recebe).
- **Execução prevista**: um horário futuro de uma rotina, calculado para o período visível.

## Success Criteria

- **SC-001**: Com as rotinas reais do escritório (36, todas com horário), a semana e o mês mostram cada rotina nos dias
  e horas em que o Paperclip vai rodá-la, conferido pelo próximo horário de cada uma.
- **SC-002**: A pessoa descobre o que roda num dia da semana sem rolar uma lista.
- **SC-003**: Nenhuma rotina aparece num horário que já passou.

## Assumptions

- O Paperclip só informa o próximo horário de cada rotina; os seguintes são calculados no navegador a partir da
  expressão de repetição de cinco campos, a mesma que a lista já mostra em texto.
- Fora do escopo: criar, editar ou arrastar rotinas e mostrar execuções passadas.
- A semana mostra sete dias a partir de hoje (ou do dia escolhido no mês): só há execuções previstas, e uma semana de
  calendário vista num sábado seria quase toda passado. O mês começa no dia de costume do idioma (domingo em português).
