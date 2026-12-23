# Plano: personagens e texturas do 3D

## Desenho

1. **Um material para tudo que é opaco.** Hoje madeira e tecido são malhas à parte só por causa da textura. O quarto canal da
   cor do vértice passa a dizer qual é o acabamento, e o material tem uma tabela com aspereza, metal, padrão e força do
   relevo. Fosco, tecido, madeira, brilhante, metal, pele e cabelo viram uma malha por área: menos chamadas, e as pessoas
   (que são uma malha só) ganham trama na roupa.
2. **Um atlas de padrões.** Uma textura que ladrilha, com um padrão por canal (veio, trama, malha, fio de cabelo). Uma
   leitura por pixel; a mesma leitura dá a cor e o relevo (pela diferença entre pixels vizinhos).
3. **Escala constante.** A UV passa a ser medida em tiles, por triângulo, na peça antes de girar: o veio segue o comprimento
   da peça, seja qual for o móvel ou o giro dele. Cada peça começa num ponto diferente do padrão.
4. **Piso e parede.** O relevo sai do claro e escuro do próprio desenho (junta escura é funda), sem textura a mais. As
   tábuas passam a 1024 pontos.
5. **Corpo contínuo.** Braço e perna são um tubo só, torneado, e cada ponto se divide entre os dois ossos perto do cotovelo
   e do joelho. Ombro, quadril e pescoço entram embaixo da roupa. A saia segue as duas coxas.
6. **Rosto e cabelo.** Crânio moldado (queixo, bochecha), pálpebra, nariz e lábios suaves; cabelo em mechas que saem da
   risca, com linha de testa. As medidas externas não mudam.

## Descartado

- **Modelos prontos (GLB)**: a aparência é montada por opções, e o projeto não baixa nem traz arquivos de modelo.
- **Relevo por textura de normais em cada material**: uma leitura a mais em todo pixel, por superfície.

## Verificação

- Testes das contas puras: escala e direção da UV, acabamento por vértice, pesos dos ossos (somam 1 e trocam na dobra),
  todas as aparências e poses sem número inválido.
- Mesma medição com carga da spec 013. Natal, Halloween, objetos de mão, sala apagada e câmera girada no navegador.
- Typecheck, `i18n:check`, suíte, build e revisão independente.
