# Feature Specification: Luz e sombra do escritório em 3D

**Feature Branch**: `feat/3d-luz-e-sombra`
**Created**: 2026-12-22
**Status**: Draft
**Input**: depois de ver o escritório em 3D no ar (spec 012), o dono pediu para melhorar mais o visual. Primeira etapa
aprovada: desempenho, sombra de contato e luz das luminárias. Personagens e texturas ficam para a etapa seguinte.

## User Scenarios & Testing

### User Story 1 - Móveis apoiados (Priority: P1)

A pessoa olha uma sala de perto e vê os móveis encostados no chão, no tapete e na parede, e os objetos encostados na mesa.

**Independent Test**: comparar a mesma sala, na mesma câmera, antes e depois.

**Acceptance Scenarios**:

1. **Given** uma mesa em cima de um tapete, **When** a pessoa olha de perto, **Then** o tapete escurece embaixo e em volta
   dela, como o piso já fazia.
2. **Given** um móvel alto, **When** a pessoa olha a frente dele, **Then** a parte perto do chão é mais escura que o alto.
3. **Given** um monitor numa mesa, **Then** o tampo escurece de leve em volta da base.
4. **Given** alguém que anda ou senta entre os móveis, **Then** as pernas recebem a mesma sombra do lugar.

### User Story 2 - Luminárias que iluminam (Priority: P1)

À noite, o abajur clareia o piso, a parede, os móveis e as pessoas perto dele, e o poste clareia a calçada, a cerca viva e
os carros que passam embaixo.

**Independent Test**: às 22h30, uma sala com gente ao lado de uma sala vazia.

**Acceptance Scenarios**:

1. **Given** a noite e uma sala com gente, **When** a pessoa olha o abajur, **Then** o lado dos móveis virado para ele fica
   mais claro que o lado oposto, e a luz diminui com a distância.
2. **Given** uma sala acesa ao lado de uma apagada, **Then** a luz do abajur não atravessa a parede.
3. **Given** a sala sem ninguém, **Then** o abajur está apagado, como hoje.
4. **Given** o dia, **Then** o abajur aceso quase não aparece, e os postes estão apagados.

### User Story 3 - Mais leve (Priority: P1)

**Acceptance Scenarios**:

1. **Given** o prédio inteiro com 14 salas, **When** ele está na tela, **Then** a placa de vídeo recebe menos trabalho que
   antes desta mudança, mesmo com a sombra e a luz novas.

### Edge Cases

- Tema de Natal ou Halloween: os enfeites recebem a mesma sombra e a mesma luz.
- Sala sendo montada ou que troca de vaga: sombra e luz acompanham a sala.
- Área sem abajur: nada muda na luz dela.

## Requirements

### Functional Requirements

- **FR-001**: A sombra de contato MUST aparecer no piso, no tapete, nos móveis, nos objetos em cima deles e nas pessoas.
- **FR-002**: O abajur MUST iluminar piso, paredes, móveis e pessoas da própria área conforme a distância e o lado, e nada
  das áreas vizinhas.
- **FR-003**: O poste MUST iluminar o que está embaixo dele na área externa, e os carros.
- **FR-004**: Abajures e postes MUST seguir as regras de hoje: acendem com gente na sala e com a noite.
- **FR-005**: O brilho em volta da lâmpada e o visual da sala apagada MUST continuar como hoje.
- **FR-006**: A biblioteca de 3D MUST ir para a versão estável atual, sem mudança visível causada só por isso.
- **FR-007**: Nenhuma dependência nova; a vista em pixel art não muda.

## Success Criteria

### Measurable Outcomes

- **SC-001**: O dono recebe imagens de antes e depois na mesma câmera: prédio e sala, de dia e de noite.
- **SC-002**: Com 14 salas na tela, o número de triângulos cai pela metade e o tempo de placa de vídeo por quadro
  diminui em tela de densidade 1, medidos no mesmo aparelho, com a mesma cena. Em tela de densidade 2 e de perto, a sombra e
  a luz novas custam no máximo 5%.
- **SC-003**: Com o 3D desligado, a página continua sem baixar nada dele.

## Assumptions

- O abajur não projeta sombra própria: a sombra de contato e a do sol bastam nesta etapa.
- **Muda a spec 012**: lá, abajures e postes eram só manchas somadas por cima. Continua sem lâmpada da biblioteca por sala;
  a conta da luz passa a ser feita no material de cada área.
