# Implementation Plan: Escritório inteiro em 3D

**Branch**: `feat/prototipo-sala-3d` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

Biblioteca, opção e ponto de ligação são os da [spec 011](../011-prototipo-sala-3d/plan.md). Muda só `client/src/world3d/`.

## Desenho

- **Coordenadas do layout.** 1 tile = 1 unidade, em coordenadas absolutas do prédio. Um modelo por área (`area.ts`),
  montado de `AreaLayout`: `walls`, `floors`, `rugs`, `wallItems` e `furniture`. A sala fixa de quatro paredes sai.
- **Linhas de parede.** No 2D, as linhas 17 e 18 são a face norte das salas do sul. No 3D elas viram piso do corredor, e a
  parede fica em pé na linha 19: vista de sul, ela cobre só essas duas linhas livres, nunca quem anda no corredor.
- **Paredes.** Uma parede fica em pé só quando está atrás da área dela e não há outra sala atrás; entre salas vizinhas,
  sempre baixa. Decide-se pelo ângulo da câmera, igual para o prédio todo.
- **Personagens.** Todos os de `sim.people()` numa cena só. Cada um é uma malha com ossos, para custar uma ou duas
  chamadas de desenho em vez de dezenas.
- **Luz.** Sem lâmpada por sala: cada área tem os próprios materiais, tingidos pela luz da sala e pelas cores de
  `daylight.ts`. Abajures, postes e faróis são brilhos somados por cima.
- **Peso.** Pisos com textura que ladrilha e uma camada de sombra de contato em baixa resolução; árvores e arbustos
  instanciados; telas num atlas por área; a sombra do sol acompanha a câmera.
- **Textos.** O `Overlay` da vista de hoje desenha num canvas por cima, alimentado com posições já projetadas: regras,
  prioridades e textos são os mesmos, e o que mudar nele vale para as duas vistas. Ícones e partículas também.
- **Histórico e projeto.** A mesma sequência de `world/index.ts`: simulação nova, carteiras só na memória durante o
  replay, sem sons nem eventos.

## Ordem

1. Esqueleto do prédio, com blocos no lugar do que falta, e medição com 12 ou mais salas. O resultado define o detalhe dos
   modelos seguintes.
2. Móveis e objetos de mão. 3. Rua, hora do dia e temas. 4. Textos, eventos, menu, sons e histórico. 5. Nova medição.

## Verificação

- Teste das contas puras (paredes, posição, cobertura dos tipos de móvel), typecheck, `i18n:check`, suíte e build.
- No navegador: cada área, noite, os dois temas, festa, alarme, clique, menu, histórico e a opção desligada.
- Revisão independente do diff.

## Conferência com a constituição

- **I**: tudo nos módulos de `world3d/`; nenhum arquivo do original muda além do gancho que já existe. **II**: só dados do
  modo demonstração. **III**: sem dependência nova. **VI**: textos reaproveitados; o que for novo passa por `tr()`.
  **VII**: sem opção nova nas configurações.
