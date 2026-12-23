# Plano: personagens e texturas do 3D

## Desenho

1. **Um material para tudo que é opaco.** Hoje madeira e tecido são malhas à parte só por causa da textura. O quarto canal da
   cor do vértice passa a dizer qual é o acabamento, e o material tem uma tabela com aspereza, metal, padrão e força do
   relevo. Fosco, tecido, madeira, brilhante, metal, pele e cabelo viram uma malha por área: menos chamadas, e as pessoas
   (que são uma malha só) ganham trama na roupa.
2. **Uma pilha de padrões.** Uma textura em camadas, com um padrão em cada uma (pintura, veio, trama, malha, fios, cachos).
   Cada ponto já traz a inclinação do relevo e o tom: uma leitura por pixel dá os dois, sem comparar pixels vizinhos (que
   deixaria o relevo em blocos de 2×2), e de longe as cópias reduzidas da textura apagam o relevo sozinhas.
3. **Escala constante.** A UV passa a ser medida em tiles, por triângulo, na peça antes de girar: o veio segue o comprimento
   da peça, seja qual for o móvel ou o giro dele. Cada peça começa num ponto diferente do padrão.
4. **Piso e parede.** O mesmo desenho é feito duas vezes: em cor e em altura (cinza). A altura vira um mapa de normais. O
   claro e escuro da cor não serve de altura: uma tábua escura não é funda. As tábuas passam a 1024 pontos.
5. **Relevo só de perto.** Longe ele não se vê e custa por pixel. A partir de 180 pixels de tela por tile ele entra aos
   poucos; o tom do padrão (veio, trama) aparece sempre.
6. **Corpo contínuo.** Braço e perna são um tubo só, feito de anéis, e cada ponto se divide entre os ossos perto da dobra.
   Cada dobra ganha um osso com metade do ângulo, porque a mistura simples de dois ossos afina o cotovelo e o joelho. A
   placa de vídeo já calcula quatro ossos por ponto: não custa mais. A saia segue as duas coxas.
7. **Rosto e cabelo.** Crânio moldado (queixo, bochecha), pálpebra, nariz e lábios; cabelo em mechas sobre uma casca com
   linha de testa. Corado, sombra do queixo e barba por fazer são cor no vértice. As medidas externas não mudam.
8. **Mãos no teclado.** A mão agora tem palma e dedos, então quem digita gira o antebraço para a palma ficar para baixo.

## Descartado

- **Modelos prontos (GLB)**: a aparência é montada por opções, e o projeto não baixa nem traz arquivos de modelo.
- **Relevo por textura de normais em cada móvel**: a pilha de padrões já traz a inclinação, na mesma leitura da cor.

## Verificação

- Testes das contas puras: escala e direção da UV, acabamento por vértice, pesos dos ossos (somam 1 e trocam na dobra),
  opções de aparência e poses sem número inválido, pano sem tampa.
- Tempo por quadro com a placa ocupada (6 desenhos por quadro), antes e depois, na mesma sessão. O relógio da placa de
  vídeo engana quando ela satura: os quadros se sobrepõem.
- Natal, Halloween, objetos de mão, noite e câmera girada no navegador.
- Typecheck, `i18n:check`, suíte, build e revisão independente.

## Medido

Tempo por quadro no mesmo Mac, 16 salas e 96 pessoas, antes e depois (mediana de três rodadas em tela Retina, de duas em
tela comum; a variação entre rodadas passa de 5%):

| Vista | Retina | Tela comum |
|---|---|---|
| Prédio | 6,1 para 6,0 ms | 3,8 para 3,3 ms |
| Sala | 6,1 para 6,3 ms | 2,8 para 2,8 ms |
| Mesa | 5,5 para 6,4 ms | 2,7 para 2,7 ms |
| Pessoa de perto | 5,8 para 7,3 ms | 2,6 para 2,6 ms |

Em tela comum, nessas quatro vistas o relevo ainda está desligado: ele só entra nos últimos passos do zoom.

Montar uma pessoa passou de 5,6 para 12,6 ms (quando ela entra ou troca de roupa), e a malha de perto, de 6 para 11 mil
triângulos (de 0,6 para 1,2 MB por pessoa). Por isso as pessoas são montadas aos poucos, ao menos uma por quadro.
O pacote do 3D passou de 187,7 para 197,3 KB com gzip.
