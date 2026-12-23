# Implementation Plan: Protótipo em 3D de uma sala do escritório

**Branch**: `feat/prototipo-sala-3d` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Contexto técnico

- Página em TypeScript puro, Vite, vitest. O mundo de hoje é Canvas 2D: `world/sim`, `world/layout` e `world/path`
  decidem quem está onde; `world/render` e `art/` desenham.
- A interface só conhece o contrato `WorldApi` (`client/src/world/api.ts`). O protótipo é uma segunda implementação dele.

## Biblioteca

- **three 0.187.0**, versão exata, em `devDependencies` (o Vite empacota; o servidor não importa nada). Licença MIT,
  conferida no `LICENSE` do pacote. A 0.188.0 saiu um dia antes deste plano: fica para depois de assentar.
- Sombra por `PCFShadowMap`, que é o padrão e já é suave desde a r182 (`PCFSoftShadowMap` saiu). Câmera pelo
  `OrbitControls`, que vem no próprio pacote.
- Descartado: motor de jogo (Babylon, PlayCanvas), por trazer física, áudio e editor que aqui ninguém usa; WebGL na mão,
  por trocar uma dependência conhecida por centenas de linhas de sombra, luz e materiais.

## Desenho

- Tudo em `client/src/world3d/` (constituição, I): `index.ts` (contrato, câmera, clique, laço, luz), `room.ts`
  (paredes, piso, jardim), `furniture.ts` (móveis), `person.ts` (personagem e poses), `labels.ts` (etiquetas e balões),
  `shape.ts` (formas e materiais comuns aos modelos) e `view.ts` (contas puras de posição e câmera, com teste).
- Único ponto de ligação: `client/src/app.ts` escolhe `createWorld3d` quando o endereço tem `?3d=1`, por `import()`. Sem
  o parâmetro, nada é baixado. Sem WebGL 2, ou se o arquivo do 3D não carregar, cai no mundo de hoje.
- O mundo 3D cria o próprio `Sim`, com a mesma arte, e lê dele a cada quadro. Nada muda em `sim/`, `layout/` ou `path/`.
- **1 tile = 1 unidade.** As linhas 0 e 1 da sala são a face da parede norte desenhada deitada: em 3D viram uma parede em
  pé na linha 2. O piso vai da linha 2 à 11.
- **Quem está sentado** usa o centro do móvel do assento, não `ch.x` e `ch.y`, que têm ajustes de pixel da vista antiga.
- Quem sai da sala some na passagem da porta: só é desenhado quem está dentro do retângulo da sala.
- Modelos próprios, montados em código com formas simples e texturas feitas em canvas. Nenhum arquivo baixado, nenhuma
  licença de terceiro além da biblioteca. As cores vêm de `Appearance` e `RoomTheme`, então cada agente continua com a
  roupa e o cabelo dele.
- Balões e etiquetas em HTML por cima do canvas, com `waitBubbleText` e `callsText` de hoje: nenhum texto novo.

## Medição

- Servidor de desenvolvimento e build na VM de testes; quadros por segundo e imagens num navegador com placa de vídeo,
  porque a VM não tem uma.
- Lado a lado: mesma sala e mesmos agentes (as duas vistas abertas sobre o mesmo escritório simulado), tema sem data,
  dia claro, 1568×723.
- Peso: tamanho comprimido dos arquivos que só a opção baixa, e comparação do pacote principal antes e depois.

## Verificação

- Teste focado das contas puras (posição de quem senta, paredes que abaixam), typecheck, `i18n:check`, suíte e build.
- Revisão independente do diff antes de entregar.

## Conferência com a constituição

- **I**: módulo novo e um gancho em `app.ts`. **II**: só dados do modo demonstração. **III**: dependência só de
  desenvolvimento. **IV e V**: nada muda no servidor nem no que cada pessoa recebe. **VI**: sem texto novo. **VII**: sem
  opção nas configurações e sem camada comum entre os dois desenhos.

## Resultado (2026-12-22)

Aparelho: Apple M2, Chrome, janela de 1568×723, monitor de 60 Hz, uma sala, build de produção.

| | Hoje | 3D |
|---|---|---|
| Quadros por segundo | 60 (teto do monitor) | 60 (teto do monitor) |
| Trabalho de JavaScript por quadro | 0,7 ms | 2,1 ms |
| Quadro inteiro, com a placa de vídeo | não medido | 4,4 ms; 6,6 ms com densidade de tela 2 (medida no servidor de desenvolvimento) |
| Baixado só com a opção | nada | 625 KB, 159 KB com gzip |
| Pacote principal | 965.015 bytes | 965.282 bytes |

O 3D desenha cerca de 245 chamadas e 450 mil triângulos por quadro, com as sombras.

Cobertura para o escritório inteiro: 24 dos 46 tipos de móvel e parede, 6 dos 15 objetos de mão e as 20 poses (videogame, pingue-pongue,
jokenpô e risada com um mesmo gesto genérico). Faltam:
divisória de vidro, bebedouro, quadro, TV, elevador, batente, espelho, prateleira, bancada, pia da copa, cafeteira,
micro-ondas, geladeira, máquina de lanches, cadeira de café, sofá, pingue-pongue, fliperama, cabine e pia do banheiro,
balcão da recepção e banco; e caixa, raquete, pipoca, controle, pedra, papel, tesoura, batom e pente.

O protótipo não lê nem grava as moedinhas guardadas no navegador: ele ainda não separa o timelapse do ao vivo, então as
carteiras ficam só na memória e a ficha do agente mostra o saldo inicial.
