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

## Falta para o prédio inteiro

- Elenco maior, primeiro nos tons de pele que faltam, com desempate para não repetir a mesma pessoa numa sala.
- Árvores, arbustos, carros, copa, banheiro, recepção, sala de jogos e as festas (Natal e Halloween).
- Gramado: de longe a repetição da foto aparece.
- Qualidade que baixa sozinha em máquina fraca, e sem o acabamento no modo de economia.
- Menos triângulos no prédio visto de longe.
- Teste de suporte da placa de vídeo ao acabamento da imagem (`post.ts`): sem ele, a cena sai direto em vez de tela preta.
- Poses no sofá, pufe e banco e objetos na mão, ainda não vistos na tela.
- Testes de personagem e de luz reescritos (os antigos medem o boneco que saiu), limpeza do código que sobrou e créditos
  com as licenças, antes de qualquer push: o repositório é público.
