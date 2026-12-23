# Plano: escritório em 3D realista

## Fontes

- **Pessoas e movimentos**: Microsoft Rocketbox (MIT, repositório arquivado pela Microsoft). 8 a 9 mil triângulos, esqueleto
  comum de 80 ossos com dedos, pálpebras e boca, 326 movimentos capturados (sentar à mesa, trabalhar, conversar, andar).
- **Móveis e superfícies**: Poly Haven (CC0). O que ela não tem (monitor, cadeira de escritório, impressora, fliperama)
  continua feito em código, com forma nova.

## Desenho

1. **Preparação fora do navegador** (`scripts/assets3d/`, rodados à mão): lê os originais, põe em metros, junta as
   texturas de cada pessoa num atlas, reduz, comprime (WebP e meshopt, já presente no pacote do three) e grava em
   `client/public/assets/3d/`. Os originais não entram no repo; a lista com origem e licença entra.
2. **Quem é quem** (`cast.ts`): função pura da aparência e da semente do agente para uma pessoa do elenco, com desempate para
   não repetir na mesma sala.
3. **Pessoa** (`person.ts` novo, sai o `figure.ts`): malha pronta, clipes com passagem suave e, por cima deles, ajustes por
   osso para o que não existe pronto (mãos no teclado, mão levantada, olhar) e para piscar e falar.
4. **Móveis** (`furniture.ts`): cada tipo aponta para um modelo ou para o desenho em código. Mesma pegada, mesma altura de
   assento e de mesa, mesmas telas vivas.
5. **Sala** (`area.ts`, `surface.ts`): parede com espessura, janelas abertas nela com vidro e cortina, rodapé, roda-teto,
   luminária de teto; materiais com cor, relevo e brilho das texturas.
6. **Luz** (`light.ts`, `index.ts`): o que já existe (luminárias e sombra de contato) mais a oclusão de tela, sol pelas janelas
   e um passe final de cor. O que pesar entra em níveis: a qualidade baixa sozinha quando o quadro passa do tempo.

## Ordem

Sala modelo completa, comparação e aprovação; depois os outros móveis, o elenco inteiro, corredor, copa, recepção, banheiro,
rua, Natal e Halloween.

## Riscos

- **Memória de vídeo**: texturas por pessoa. Limite: atlas de 2048×1024 e meia resolução em telas pequenas.
- **Aparência**: nem toda opção existe pronta. Aceito pelo dono; o que dá para manter é sexo, tom de pele, cor de cabelo
  aproximada e cor da roupa.
- **Peso do repo**: 25 MB no máximo, em pasta própria que o upstream não tem.
- **Pessoas prontas são pessoas genéricas**: nenhuma imita alguém real; o elenco não usa trajes religiosos como fantasia.

## Descartado

- **Continuar só em código**: duas etapas mostraram o teto (rosto e roupa).
- **Gerar modelos por IA em serviço externo**: chave, custo e origem incerta.
- **Mixamo, Sketchfab e afins**: a licença não permite redistribuir num repo público.

## Correções depois da revisão independente e da sala modelo

- **Movimentos por sexo**: os clipes `m_` e `f_` ficam separados; misturar os esqueletos entorta quadril e ombro.
- **WebP só economiza download**, não memória de vídeo: por isso só o corpo de quem está presente é carregado. Se o elenco
  inteiro passar do limite, os atlas diminuem ou vão para KTX2.
- **Oclusão de tela própria** (`post.ts`): o `GTAOPass` do three foi pensado para outro caminho e não existe mais na versão
  0.188 para WebGL. Meia resolução, oito amostras, com a profundidade guardada ao lado para o desfoque.
- **Cor da cena em 11 bits por canal** (`UnsignedInt101111Type`): metade da banda da meia precisão, sem diferença visível.

## O que mudou ao levar para o prédio

- **Elenco** (`cast.ts`): 23 pessoas. Quem já ganhou um rosto fica com ele, e a escolha é guardada no navegador: ela depende de
  quem estava na sala, então recalcular daria outro rosto. Em outro navegador, o mesmo agente pode ter outro. Repetir alguém na
  mesma sala custa caro na conta, mas ainda acontece quando os outros seriam bem menos parecidos.
  A pele é levada ao tom do agente por uma multiplicação com limite.
- **Plantas** (`foliage.ts`): folhas fotografadas em cartões, com a normal apontando para fora da copa. O pinheiro de Natal e o
  festão usam os mesmos ramos.
- **Duas malhas por peça** (`levels` em `shape.ts`): a simplificada entra quando o erro dela não chega a dois pixels. A sombra
  do sol usa sempre a simplificada.
- **Bordas** (`post.ts`): 4 amostras em tela comum e 2 em Retina, onde isso leva o quadro da sala de 13,3 para 11,4 ms.
- **Degraus** (`quality.ts`): acabamento, nitidez de Retina e, por fim, a pixel art. Só desce. Antes de descer, doze quadros sem
  desenhar dizem se quem está lento é o navegador (economia de bateria prende em 30 quadros por segundo). Rascunho ou anexo por
  mandar segura a troca para a pixel art (aviso `habblaud:reload`, que a caixa de mensagem pode recusar). `?simples=1` e `?simples=2` abrem
  a página nos degraus de baixo.
- **Mão** (`handTurn` em `person.ts`): a base do giro precisa ser destra. Espelhada, os dedos ficavam dobrados em toda pose.
- **Arquivo que não chega:** passados 15 segundos, a página abre em pixel art e a próxima visita tenta de novo. Se falta só o
  arquivo de uma pessoa, o agente usa o corpo de alguém parecido, e o balão e o clique valem desde o começo. O corpo certo entra assim que chega.
- **Memória de vídeo:** o corpo que ninguém usa e as texturas do acabamento desligado saem da placa.

## Não conferido

- Celular, Safari e notebook fraco.
- A volta sozinha para a pixel art numa máquina que de fato não dá conta: só com a lentidão simulada
  no navegador.
