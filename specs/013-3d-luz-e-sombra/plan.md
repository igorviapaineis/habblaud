# Implementation Plan: Luz e sombra do escritório em 3D

**Branch**: `feat/3d-luz-e-sombra` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Medido antes de mudar

Apple M2, Chrome, build de produção, modo demonstração, 14 salas, 62 pessoas, 22h30, janela de 1837 x 780.

| Vista | Densidade | Script por quadro | Placa de vídeo (média / 90%) | Chamadas de desenho | Triângulos |
|---|---|---|---|---|---|
| Prédio | 1 | 3,5 ms | 6,6 / 11,0 ms | 750 a 905 | 1,32 milhão |
| Prédio | 2 | 3,9 ms | 7,3 / 12,6 ms | 757 a 915 | 2,20 milhões (com o passe da sombra) |
| Sala | 1 | 2,6 ms | 4,2 / 9,3 ms | 264 a 375 | 0,72 milhão |
| Sala | 2 | 3,7 ms | 6,6 / 15,2 ms | 265 a 376 | 1,47 milhão (com o passe da sombra) |

Quatro vezes mais pixels custam só 10% a mais no prédio: o peso está nos triângulos, nas chamadas e no passe da sombra do
sol. Conta nova por pixel cabe; malha nova, não.

## Desenho

1. **Biblioteca.** Three.js 0.188 num commit só dela. A luz do céu passou a refletir nos materiais: a intensidade dela
   desce para a imagem ficar como estava.
2. **Menos triângulos.** A caixa de canto arredondado passa de 108 para 44 triângulos, com um chanfro só e normais macias.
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
