# Feature Specification: Protótipo em 3D de uma sala do escritório

**Feature Branch**: `feat/prototipo-sala-3d`
**Created**: 2026-12-22
**Status**: Draft
**Input**: ver uma sala do escritório em 3D, no clima dos jogos de casa vista de cima em ângulo (câmera que gira e
aproxima, paredes da frente cortadas, luz quente e sombras), para decidir se o visual 3D segue ou não. É um protótipo
para decisão, não a troca do visual.

## User Scenarios & Testing

### User Story 1 - Ver a sala em 3D e decidir (Priority: P1)

O dono do escritório abre a página com a opção do protótipo ligada e vê uma sala de setor em 3D, com os mesmos agentes
que o escritório de hoje mostraria nela. Com imagens lado a lado e os números medidos, decide se o visual segue.

**Independent Test**: abrir o modo demonstração com a opção ligada mostra a sala mobiliada e três agentes: um
trabalhando no computador, um andando e um de mão levantada com balão.

**Acceptance Scenarios**:

1. **Given** a opção ligada, **When** a página abre, **Then** aparece uma sala com mesas, cadeiras, tapete, plantas,
   estante, luz quente e sombras, nos mesmos lugares da sala de hoje.
2. **Given** um agente trabalhando, um passeando e um esperando a pessoa, **When** ela olha a sala, **Then** o primeiro
   digita na mesa, o segundo anda pelo caminho que a simulação escolheu e o terceiro está de mão levantada com o
   motivo no balão.
3. **Given** um agente que sai da sala (elevador, copa, outra sala), **When** ele passa da porta, **Then** some da vista
   sem atravessar parede, e reaparece ao voltar.

### User Story 2 - Girar, aproximar e enquadrar (Priority: P1)

A pessoa gira a sala, aproxima e volta ao enquadramento inteiro. As paredes entre ela e a sala abaixam sozinhas.

**Acceptance Scenarios**:

1. **Given** a sala aberta, **When** a pessoa arrasta, **Then** a câmera gira em volta da sala, sem passar por baixo do
   piso; a roda ou a pinça aproxima e afasta dentro de limites.
2. **Given** qualquer ângulo, **When** uma parede fica entre a câmera e a sala, **Then** ela abaixa, com os quadros
   presos nela, e volta a subir quando deixa de atrapalhar.
3. **Given** a câmera em qualquer lugar, **When** a pessoa pede a visão geral (botão ou tecla de hoje), **Then** a sala
   inteira cabe na área livre dos painéis.

### User Story 3 - Clicar no agente como hoje (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a sala em 3D, **When** a pessoa clica num personagem, **Then** acontece o mesmo de hoje: a ficha do agente
   abre e, no modo equipe, a pendência dele.
2. **Given** um arrasto que começa em cima de um personagem, **When** ela solta, **Then** nada é aberto.
3. **Given** a lista lateral, **When** ela escolhe um agente ou uma sala, **Then** a vista vai até ele, trocando de sala
   se preciso.

### User Story 4 - Nada muda com a opção desligada (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a página sem a opção, **When** ela abre, **Then** o escritório é o de hoje e nada do 3D é baixado.
2. **Given** um navegador sem suporte a 3D, **When** a opção é ligada, **Then** abre o escritório de hoje.

### Edge Cases

- Nenhuma sala aberta: a vista fica vazia até a primeira aparecer, sem erro.
- A sala mostrada some (sessões encerradas) ou muda de lugar: a vista passa para outra sala ou acompanha a mudança.
- Aba escondida: a vista para de desenhar; ao voltar, a simulação avança o tempo que passou, como hoje.
- Móvel sem modelo próprio: aparece um bloco simples no lugar, para a sala nunca ficar com buraco.

## Requirements

### Functional Requirements

- **FR-001**: O protótipo MUST ficar atrás de uma opção desligada por padrão; sem ela, o visual e o que a página baixa
  MUST continuar iguais.
- **FR-002**: A posição, o caminho, o estado e o lugar de cada agente MUST vir da simulação de hoje; o protótipo só
  troca o desenho.
- **FR-003**: A disposição dos móveis MUST ser a que a sala já tem hoje.
- **FR-004**: A câmera MUST girar, aproximar e enquadrar a sala, com mouse e com toque.
- **FR-005**: As paredes entre a câmera e a sala MUST abaixar sozinhas.
- **FR-006**: O clique num personagem MUST disparar as mesmas ações de hoje; arrastar não conta como clique.
- **FR-007**: A roupa, o cabelo e a pele de cada personagem MUST seguir a aparência que o agente já tem.
- **FR-008**: O balão de espera MUST usar o mesmo texto de hoje, nos idiomas de hoje.
- **FR-009**: Modelos MUST ser próprios ou de licença livre conferida e registrada; nada de outro jogo.
- **FR-010**: O servidor MUST continuar sem dependência de execução nova.

## Success Criteria

### Measurable Outcomes

- **SC-001**: O dono compara a mesma sala, com os mesmos agentes, no visual de hoje e no 3D, em imagens lado a lado.
- **SC-002**: O peso extra da página e os quadros por segundo com uma sala estão medidos, com o aparelho e o tamanho da
  janela informados.
- **SC-003**: Com a opção desligada, a página baixa zero byte do 3D.
- **SC-004**: Há uma lista do que faltaria para o escritório inteiro e uma recomendação de seguir ou não.

## Assumptions

- "Uma sala" é uma sala de projeto por vez; corredor, recepção, copa, banheiros, rua e cidade ficam fora.
- Temas de Natal e Halloween, dia e noite, obra e desmontagem da sala, festa e alarme, rodas e jogos ficam fora: entram
  na lista do que faltaria.
- A opção é um parâmetro no endereço da página, sem botão nas configurações: quem decide é uma pessoa, uma vez.
- Sem publicação: o protótipo fica na própria branch até a decisão.
