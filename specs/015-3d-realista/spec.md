# Feature Specification: Escritório em 3D realista

**Feature Branch**: `feat/3d-refeito`
**Created**: 2026-12-23
**Status**: Prédio inteiro pronto (sala modelo aprovada em 23/12/2026); falta a aprovação do dono para publicar
**Input**: pedido do dono: o 3D "ainda está longe da qualidade do The Sims 2"; refazer do zero o que for preciso e chegar
nesse nível ou acima. Aprovado baixar pessoas e móveis prontos com licença livre.

## User Scenarios & Testing

### User Story 1 - Pessoas que parecem pessoas (Priority: P1)

Quem aproxima a câmera vê gente com proporção, rosto, cabelo e roupa realistas, que pisca, respira, digita, conversa e anda
com movimento natural.

**Independent Test**: a mesma sala, na mesma câmera, antes e depois.

**Acceptance Scenarios**:

1. **Given** um agente, **When** a página abre de novo no mesmo navegador, **Then** ele é a mesma pessoa, a mais parecida
   com a aparência que já tinha (sexo, pele, cabelo e tipo de roupa). Em outro navegador pode ser outra, porque a escolha
   desvia de quem já está na sala.
2. **Given** dois agentes na mesma sala, **Then** eles não são a mesma pessoa com a mesma roupa enquanto houver opção.
3. **Given** cada pose que existe hoje (digitar, andar, correr, levantar a mão, dormir, beber, conversar e as outras),
   **Then** ela é reconhecível, com os pés no chão, sentada na cadeira e com as mãos no teclado.
4. **Given** a troca de pose, **Then** o corpo passa de uma para outra sem pular.

### User Story 2 - Salas que parecem salas (Priority: P1)

Paredes na altura de gente, com janelas, cortinas, rodapé, quadros e luminárias; piso, tapete e parede com material real;
móveis com forma e acabamento de móvel.

**Acceptance Scenarios**:

1. **Given** uma sala de dia, **Then** entra luz pelas janelas e há sombra suave embaixo e entre os móveis.
2. **Given** a mesma sala à noite, **Then** as luminárias iluminam o que está perto e a sala continua legível.
3. **Given** cada tipo de móvel, **Then** ele ocupa o mesmo lugar e tem a mesma função de hoje (sentar, abrir, tela que muda).

### User Story 3 - Continua usável (Priority: P1)

**Acceptance Scenarios**:

1. **Given** o escritório real do dono, **Then** roda a 60 quadros por segundo no computador do dono.
2. **Given** uma máquina que não dá conta, **Then** a qualidade baixa sozinha, sem travar.
3. **Given** a página abrindo, **Then** o prédio aparece logo e as pessoas entram conforme os arquivos chegam; se um arquivo
   falhar, a vista em pixel art continua disponível.

### Edge Cases

- Chapéu de Natal e de Halloween, objeto na mão, balão, mão levantada e clique continuam certos em qualquer pessoa.
- Penteado, barba e acessório escolhidos que nenhuma pessoa pronta tem: fica a mais parecida (perda aceita pelo dono).

## Requirements

- **FR-001**: A simulação, a interface, os cliques, as permissões e o que o servidor envia MUST ficar como estão: muda só o
  desenho em `client/src/world3d`, mais a espera e o aviso antes de a página voltar sozinha para a pixel art.
- **FR-002**: Todo arquivo de terceiros MUST ter licença que permita redistribuir (MIT ou CC0), com origem e aviso no repo.
- **FR-003**: Nenhum serviço externo MUST ser chamado pelo navegador: os arquivos são servidos pelo próprio Habblaud.
- **FR-004**: A primeira sala modelo MUST ser aprovada pelo dono antes de o resto do prédio mudar.
- **FR-005**: `?3d=0` e o botão das Configurações MUST continuar levando à pixel art.

## Success Criteria

- **SC-001**: na nota visual (abaixo), nenhuma categoria da sala modelo fica abaixo de 2.
- **SC-002**: o dono prefere a sala nova nas imagens lado a lado.
- **SC-003**: a sala modelo custa no máximo 12 ms de placa de vídeo por quadro em tela Retina no Mac dele.
- **SC-004**: os arquivos no repo somam no máximo 25 MB, e abrir o escritório real baixa no máximo 12 MB na primeira vez.

## Nota visual antes de mudar

Escala da skill `threejs-aaa-graphics-builder` (0 a 3), com as categorias traduzidas para um escritório. As imagens de
referência dela são de jogos de fliperama escuros: servem para a escala, não para o estilo.

| Categoria | Antes | Motivo |
|---|---|---|
| Direção de arte | 1,5 | coerente, mas de brinquedo: tudo laranja e saturado |
| Pessoas | 1 | cabeça grande, rosto pintado, braço de tubo |
| Leitura do estado (mão levantada, tela, placa) | 2,5 | clara de longe |
| Clique e retorno | 2 | anel, balão e painel certos |
| Ambiente | 1 | parede baixa, sala vazia, gramado liso sem horizonte |
| Materiais | 1,5 | veio e trama desenhados, sem variação de brilho |
| Luz | 1,5 | luz do abajur boa; de dia, chapada e sem janela |
| Movimento | 1 | balanço de juntas, sem peso nem expressão |
| Interface sobre o 3D | 2 | já cuidada |
| Desempenho medido | 2,5 | medido nas duas etapas anteriores |

Média 1,6. Falha automática da skill: o personagem ainda é feito de peças simples.

## Nota da sala modelo (23/12/2026)

Mesma escala e mesmas câmeras.

| Categoria | Antes | Agora | Evidência |
|---|---|---|---|
| Direção de arte | 1,5 | 2,5 | tons de escritório de verdade; cor forte só no que é da sala |
| Pessoas | 1 | 2,5 | rosto, cabelo, mãos e roupa de gente; ainda são 4 para todos |
| Leitura do estado | 2,5 | 2,5 | balões, telas e quadro continuam legíveis |
| Clique e retorno | 2 | 2 | igual: anel, balão e ficha |
| Ambiente | 1 | 2 | sala completa; árvores, arbustos e carros ainda são de brinquedo |
| Materiais | 1,5 | 2,5 | madeira, tijolo, feltro e metal com relevo e brilho próprios |
| Luz | 1,5 | 2,5 | sombra nos cantos, cor neutra de dia e abajur quente à noite |
| Movimento | 1 | 2 | andar, sentar e conversar gravados de gente |
| Interface sobre o 3D | 2 | 2 | igual |
| Desempenho medido | 2,5 | 2 | sala 10,4 a 11,2 ms e prédio 10,8 a 11,7 ms por quadro (Retina, 13 salas, 49 pessoas) |

Média 2,3. A meia distância chegou a uma medida de 13 ms, e o prédio soma 959 mil triângulos, acima dos 750 mil do guia.

Semelhança com o agente, medida em 400 aparências: homem e mulher sempre certos; em 45% o tom de pele fica longe do
desenhado, porque o elenco da sala modelo tem 4 pessoas e nenhuma mulher de pele escura. É o primeiro item do elenco inteiro.

## Nota do prédio inteiro (23/12/2026)

Mesma escala, dada por quem fez: vale como comparação, não como veredito.

| Categoria | Sala modelo | Prédio | Evidência |
|---|---|---|---|
| Direção de arte | 2,5 | 2,5 | copa, recepção, banheiro, rua e festas na mesma linguagem |
| Pessoas | 2,5 | 2,5 | 23 pessoas, sem repetir numa sala de oito; a pele chega ao tom do agente |
| Leitura do estado | 2,5 | 2,5 | mão levantada com os dedos para cima, balões, telas e quadro |
| Clique e retorno | 2 | 2 | igual |
| Ambiente | 2 | 2,5 | árvores, cerca viva, canteiros, carros e postes; gramado sem repetição visível |
| Materiais | 2,5 | 2,5 | os mesmos, no prédio inteiro |
| Luz | 2,5 | 2,5 | dia, entardecer e noite, com poste e abajur |
| Movimento | 2 | 2 | poses conferidas uma a uma, em pé e sentado |
| Interface sobre o 3D | 2 | 2 | igual |
| Desempenho medido | 2 | 2 | uns 11 ms por quadro no prédio e na sala, no Mac do dono |

Média 2,3.

**Desempenho** (Retina, 3840×1576, 17 áreas, 49 pessoas), com a placa de vídeo em carga cheia, o mesmo teste da sala modelo:
prédio, sala e meia distância em uns 11 ms por quadro, e perto em uns 13 ms (quadros desenhados por segundo; o cronômetro da
placa, em Retina, soma a fila e não serve aqui). O SC-003 (12 ms na sala) vale; a vista de perto
passa um pouco. Em uso normal, o prédio oscilou entre 53 e 60 quadros por segundo com o Mac ocupado, e as outras vistas ficaram
em 60. O prédio usa uns 420 desenhos por quadro, e a sala inteira de perto até 1,7 milhão de triângulos, acima do guia da skill
(300 e 750 mil).
