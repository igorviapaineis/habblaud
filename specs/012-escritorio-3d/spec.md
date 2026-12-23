# Feature Specification: Escritório inteiro em 3D

**Feature Branch**: `feat/prototipo-sala-3d`
**Created**: 2026-12-22
**Status**: Draft
**Input**: depois de ver o protótipo de uma sala (spec 011), o dono pediu o escritório todo em 3D para testar e ver como
fica. Depois de ver o resultado em produção, pediu um botão nas Configurações e, em seguida, o 3D ligado por padrão.

## User Scenarios & Testing

### User Story 1 - Ver o prédio inteiro em 3D (Priority: P1)

A pessoa abre a página com a opção ligada e vê o prédio todo: salas dos setores, recepção com elevadores, banheiros,
copa, lounge, corredor, jardim e rua, com todos os agentes onde a simulação os colocou.

**Independent Test**: o modo demonstração com várias salas mostra o prédio inteiro na área livre da tela, e um agente que
sai da sala é visto andando pelo corredor até a copa, sem sumir no caminho.

**Acceptance Scenarios**:

1. **Given** a opção ligada, **When** a página abre, **Then** o prédio inteiro aparece enquadrado, com as mesmas salas,
   móveis e lugares do escritório de hoje.
2. **Given** um agente que vai à copa, ao banheiro, ao lounge ou ao elevador, **When** a pessoa acompanha, **Then** ele
   anda por portas e corredor, senta, usa as máquinas, entra no elevador e some só quando a simulação o tira de cena.
3. **Given** uma sala que surge ou é desmontada, **When** isso acontece, **Then** o prédio muda na hora, sem recarregar,
   e o lugar vazio vira jardim.

### User Story 2 - Andar pelo prédio com a câmera (Priority: P1)

**Acceptance Scenarios**:

1. **Given** o prédio aberto, **When** a pessoa arrasta, gira ou usa a roda, **Then** a câmera desliza, gira e aproxima
   dentro dos limites do terreno, com mouse, toque e teclado.
2. **Given** qualquer ângulo, **When** uma parede esconderia uma sala ou o corredor, **Then** ela fica abaixada.
3. **Given** a lista lateral, **When** ela escolhe um agente ou uma sala, **Then** a câmera vai até lá.

### User Story 3 - Ler o escritório como hoje (Priority: P1)

**Acceptance Scenarios**:

1. **Given** muitos agentes na tela, **When** a câmera está longe, **Then** aparecem as placas das salas e só os balões
   que importam, com as mesmas regras de hoje; de perto, nome, conta, cargo e atividade.
2. **Given** um agente esperando a pessoa, **When** ela olha o prédio de longe, **Then** o alerta continua visível.
3. **Given** o clique num agente e o botão direito numa sala, **Then** acontece o mesmo de hoje.

### User Story 4 - Hora do dia, datas e eventos (Priority: P2)

**Acceptance Scenarios**:

1. **Given** a noite, **When** a pessoa olha o prédio, **Then** a área externa escurece, salas com gente ficam acesas e
   salas vazias, apagadas.
2. **Given** o tema de Natal ou de Halloween, **Then** aparecem os enfeites, as cores e as fantasias da época.
3. **Given** um PR mergeado ou um CI que falhou, **Then** a sala tem a festa ou o alarme de hoje, com a mesma faixa.
4. **Given** o histórico em reprodução, **Then** o prédio em 3D reproduz o passado e volta ao vivo no fim, sem mexer nas
   moedinhas guardadas.

### User Story 5 - Nada muda com a opção desligada (Priority: P1)

**Acceptance Scenarios**:

1. **Given** a página sem a opção, **When** ela abre, **Then** o escritório é o de hoje e nada do 3D é baixado.

### User Story 6 - Ligar pelas Configurações (Priority: P1)

A pessoa liga e desliga o 3D nas Configurações, sem precisar conhecer o endereço com `?3d=1`.

**Acceptance Scenarios**:

1. **Given** a vista de sempre, **When** a pessoa liga "Escritório em 3D", **Then** a página recarrega em 3D e
   continua assim nas próximas visitas neste navegador.
2. **Given** o 3D aberto pela opção ou pelo endereço, **When** ela desliga, **Then** a página recarrega na vista de sempre.
3. **Given** a opção ligada e um 3D que falha, para de desenhar ou não pode ser baixado, ou um navegador sem suporte,
   **Then** aparece a vista de sempre, sem recarregar em laço. A opção fica desligada, menos quando só o download falhou:
   aí a próxima visita tenta de novo.
4. **Given** alguém que nunca mexeu na opção, **When** abre a página, **Then** vê o escritório em 3D.
5. **Given** um navegador que não deixa gravar preferências, **When** a pessoa liga ou desliga, **Then** a vista muda mesmo
   assim, só naquele endereço.

### Edge Cases

- Prédio sem nenhuma sala: aparecem as áreas comuns e o jardim.
- Muitas salas de uma vez: o prédio é montado aos poucos, sem travar a página.
- Prédio de um projeto só (cidade dos projetos): mostra só as salas dele, como hoje.
- Economia de energia e aba escondida: os mesmos limites de desenho de hoje.

## Requirements

### Functional Requirements

- **FR-001**: O 3D MUST vir ligado e poder ser desligado nas Configurações ou por `?3d=0`; desligado, nada do 3D é baixado.
- **FR-002**: Simulação, disposição, caminhos e regras de texto MUST ser as de hoje; só o desenho é outro.
- **FR-003**: Os 46 tipos de móvel e item de parede e os 15 objetos de mão MUST ter modelo próprio.
- **FR-004**: Todo agente que hoje aparece MUST aparecer no 3D no mesmo lugar, em qualquer área do prédio.
- **FR-005**: Placas, nomes, balões, avisos e faixas MUST seguir as mesmas prioridades e os mesmos textos de hoje.
- **FR-006**: A câmera MUST deslizar, girar, aproximar, enquadrar o prédio e ir até uma sala ou um agente.
- **FR-007**: A luz MUST seguir a hora e a preferência de hoje, com cada sala acesa ou apagada por conta própria.
- **FR-008**: Temas sazonais, festa, alarme, rua, elevadores, jogos, sons e histórico MUST funcionar no 3D.
- **FR-009**: Modelos MUST ser próprios; nenhuma dependência nova além da biblioteca já escolhida na spec 011.

## Success Criteria

### Measurable Outcomes

- **SC-001**: O dono recebe imagens do prédio inteiro de longe e de perto, lado a lado com o de hoje, de dia, de noite e
  nos dois temas.
- **SC-002**: Os quadros por segundo estão medidos com poucas e com muitas salas (12 ou mais, 40 ou mais agentes), com o
  aparelho informado; a meta é 60 no aparelho de teste.
- **SC-003**: Com a opção desligada, a página baixa zero byte do 3D.
- **SC-004**: Tudo o que ficou aproximado ou de fora está listado para o dono.

## Assumptions

- Ligado por padrão por decisão do dono (2026-12-22). A escolha vale por navegador.
- A cidade dos projetos e a visita a outros prédios continuam no visual de hoje; o pedido é o escritório.
- **Aproximações aceitas de saída**: a montagem da sala anima em bloco, não móvel por móvel; o espelho do banheiro não
  mostra reflexo; teias e ícones sobre a cabeça usam o desenho de hoje por cima da cena.
