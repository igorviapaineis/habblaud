# Implementation Plan: Luz e sombra do escritório em 3D

**Branch**: `feat/3d-luz-e-sombra` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Medido

Apple M2, Chrome, build de produção, modo demonstração, 14 salas, 62 pessoas, 22h30, janela de 1837 x 780. Tempo da placa de
vídeo por quadro, com o mesmo quadro desenhado cinco vezes seguidas: sem carga, o aparelho baixa o ritmo e o tempo não diz
nada (foi o erro da primeira medição, que parecia mostrar que pixel não custava).

| Vista | Densidade | Antes | Depois |
|---|---|---|---|
| Prédio | 1 | 6,1 ms | 5,0 ms |
| Prédio | 2 | 11,3 ms | 11,5 ms |
| Sala | 1 | 3,8 ms | 3,8 ms |
| Sala | 2 | 12,2 ms | 12,5 ms |

Triângulos por quadro com o prédio na tela: de 1,27 para 0,57 milhão (com o passe da sombra, de 2,13 para 1,01). Em tela
de densidade 2, a sombra e a luz novas custam cerca de 2%, perto da variação entre uma medição e outra.

## Desenho

1. **Biblioteca.** Three.js 0.188 num commit só dela. A luz do céu passou a refletir nos materiais, e cada lâmpada soma
   brilho em todo pixel: céu e preenchimento viram contas de uma linha no material, e só o sol fica como lâmpada.
2. **Menos triângulos.** A caixa de canto arredondado passa de 108 para 44 triângulos, com um chanfro só e normais macias.
   Cada malha guarda também uma versão simplificada, usada de longe e sempre no passe da sombra do sol.
3. **Menos chamadas.** Fosco, brilhante e metal viram um material só. A aspereza vai no quarto canal da cor do vértice, que
   não era usado, e as pessoas passam a ter o brilho certo em cada peça.
4. **Sombra de contato.** Cada área ganha um mapa de alturas visto de cima (o topo dos móveis), desfocado. No pixel, quem
   está abaixo da altura em volta escurece. Substitui a camada de sombra pintada sobre o piso, que ficava embaixo do tapete.
5. **Luminárias.** Os materiais da área recebem a posição dos abajures dela (no máximo dois) e somam a luz conforme a
   distância e a direção da face. Como o material é de cada área, a luz não vaza para a vizinha, não há lâmpada da
   biblioteca na cena e o número de lâmpadas não recompila nada. Postes ficam a cada 10 tiles: a conta usa o mais perto.

## Descartado

- **Lâmpadas da biblioteca (`PointLight`)**: cada uma custa em todo pixel do prédio, atravessa paredes e recompila os
  materiais quando a quantidade muda.
- **Oclusão em tela (`GTAOPass` e parentes)**: saíram da biblioteca na 0.188, e um passe a mais custa em todo quadro.
- **Sombra gravada nos vértices**: um tampo de mesa só tem vértices nas pontas, então a base do monitor não escureceria.

## Verificação

- Testes das contas puras: caixa chanfrada (faces para fora, tamanho), aspereza por vértice, mapa de alturas.
- Mesma medição e mesmas fotos no fim. Natal, Halloween, sala apagada, festa e alarme no navegador.
- Typecheck, `i18n:check`, suíte, build e revisão independente.

## Conferência com a constituição

- **I**: só `client/src/world3d/`, mais a versão da biblioteca. **II**: imagens só do modo demonstração. **III**: sem
  dependência nova. **VI**: nenhum texto novo na tela. **VII**: sem opção nova.
