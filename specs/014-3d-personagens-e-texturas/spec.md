# Feature Specification: Personagens e texturas do escritório em 3D

**Feature Branch**: `feat/3d-personagens-e-texturas`
**Created**: 2026-12-22
**Status**: Implementada
**Input**: segunda etapa da melhoria do 3D, aprovada pelo dono depois da luz e da sombra (spec 013): os personagens deixarem
de parecer bonecos de madeira, e madeira, tecido e parede ganharem textura.

## User Scenarios & Testing

### User Story 1 - Pessoas com corpo de gente (Priority: P1)

A pessoa aproxima a câmera de uma sala e vê gente: ombro que continua o tronco, braço e perna que dobram sem emenda, roupa
com barra e punho, rosto com pálpebra, nariz e boca, cabelo com mechas.

**Independent Test**: os mesmos personagens, na mesma pose e na mesma câmera, antes e depois.

**Acceptance Scenarios**:

1. **Given** alguém em pé, **When** visto de perto, **Then** não há bola no ombro nem corte entre braço e antebraço, e a
   barra da camisa é uma linha limpa sobre a calça.
2. **Given** alguém digitando ou sentado, **Then** cotovelo e joelho dobram em curva, e a saia acompanha as pernas.
3. **Given** dois agentes de aparências diferentes, **Then** cada cor, corte de cabelo, barba, roupa e acessório escolhido
   continua reconhecível.
4. **Given** qualquer pose (andar, levantar a mão, dormir, beber, comemorar), **Then** nada se solta nem atravessa o corpo
   mais do que hoje.

### User Story 2 - Materiais que se reconhecem (Priority: P1)

De perto, madeira tem veio no sentido da peça, tecido tem trama, parede tem relevo de reboco, tijolo ou lambri, e o piso
tem junta entre as tábuas.

**Acceptance Scenarios**:

1. **Given** uma mesa e uma perna de mesa, **Then** o veio tem o mesmo tamanho nas duas e segue o comprimento da peça.
2. **Given** um sofá, um tapete e uma camiseta, **Then** a trama aparece de perto e some de longe, sem cintilar.
3. **Given** a parede de tijolo ou de lambri, **Then** as juntas têm luz e sombra.

### User Story 3 - Continua leve (Priority: P1)

**Acceptance Scenarios**:

1. **Given** um escritório cheio (16 salas e 96 pessoas), **Then** o prédio e a sala custam por quadro o mesmo que antes,
   além da variação da medição, e a vista mais próxima gasta só a folga que já existe nela.

### Edge Cases

- Chapéu de Natal ou Halloween, capa de vampiro, boné e gorro continuam no lugar em qualquer cabelo.
- Pessoa carregando caixa, notebook, café ou papel: a mão segura o objeto.
- Câmera girada e sala apagada: nenhuma textura fica com cor diferente da luz do lugar.

## Requirements

### Functional Requirements

- **FR-001**: Braço, perna e tronco MUST ser contínuos nas articulações em todas as poses existentes.
- **FR-002**: Toda opção de aparência existente (pele, 14 cabelos, 7 roupas, barbas, acessórios, calça, short e saia) MUST
  continuar reconhecível; nenhuma nova.
- **FR-003**: A altura, o tamanho da cabeça e o lugar das mãos MUST continuar como hoje, para balão, cadeira, mesa e objeto
  de mão continuarem certos.
- **FR-004**: Madeira, tecido, pele, cabelo, parede e piso MUST ter textura própria em escala constante.
- **FR-005**: As texturas MUST ser desenhadas em código, sem arquivo novo para baixar.
- **FR-006**: Nenhuma dependência nova; a vista em pixel art não muda.

## Success Criteria

- **SC-001**: O dono recebe imagens de antes e depois: personagens lado a lado, rosto de perto, gente sentada, móveis e sala.
- **SC-002**: No mesmo aparelho e na mesma cena, o tempo por quadro fica até 5% acima do atual na vista do prédio. Nas
  vistas de perto, onde a textura aparece, pode passar disso, desde que fique abaixo de metade do quadro de 60 Hz (8,3 ms).
- **SC-003**: O pacote do 3D cresce no máximo 10 KB com gzip.

## Assumptions

- O estilo continua de desenho animado, no clima do jogo de referência, sem copiar modelos dele.
- Piscar, falar com a boca e dedos separados ficam fora desta etapa.
