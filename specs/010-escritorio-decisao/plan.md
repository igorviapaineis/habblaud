# Implementation Plan: Escritório de decisão no modo equipe

**Branch**: `feat/escritorio-decisao` | **Date**: 2026-12-22 | **Spec**: [spec.md](./spec.md)

## Contexto técnico

- Servidor Node sem dependências de runtime, página em TypeScript puro, vitest. Paperclip 2026.1207.0 (rotas conferidas
  no código dessa versão).
- Tudo no modo equipe; código novo em módulos próprios, com ganchos curtos nos arquivos do upstream (constituição, I).
- Leituras e gravações usam a chave da própria pessoa, como hoje. Nada de pendência entra no snapshot (II).

## 1. Fila de decisão

**Servidor (`server/team/inbox.ts`, `server/team/reviewer.ts` novo)**

- Ordem no fim de `entries()` para a visão `mine`: `question|blocked|recovery` (0), `review|other` (1), `task` (2), `sent`
  (3); dentro do grupo, `since` crescente, sem data por último.
- Agente da revisão: a lista de issues do Paperclip devolve `executionState` nulo e não diz quem comentou por último;
  o agente sai da mesma regra do detalhe (`returnAssignee`, último comentário de agente, `createdByAgentId`), movida
  para `returnAgent(issue, comments)` e usada nos dois lugares. Uma leitura de issue e uma de comentários
  (`order=desc&limit=20`) por revisão, até 4 ao mesmo tempo, em cache por `issueId` + data da atividade; falha deixa a
  linha sem agente.
- Esse agente vai só em `item.agent` e `item.agentId` (id do escritório). `Entry.agentId`, que alimenta `seesEntry` e
  `roleOn`, **não muda**. Se a lista `agents` da ACL esconde o agente da pessoa, o nome e o id não vão.
- `why`: tabela fixa dos textos do Paperclip e dois padrões (`Blocks N task(s)...`); o resto passa como veio.
- `href` só com `adminOf(email, account)`.
- Links internos: `InboxDetail.links` = código da tarefa → `ref`, só das que estão na lista da própria pessoa.

**Página (`client/src/ui/inbox.ts`, `inbox-model.ts`)**

- `renderMarkdown` de `ui/markdown.ts` no lugar do leitor próprio (`markdownBlocks` e `inlineSpans` saem), com um gancho
  opcional para links relativos.
- Filtro por agente (com "Sem agente"), `next()` na ordem e no filtro, botão "Próxima", aviso do envio na seguinte.
  "Próxima" com texto ou anexo pede um segundo clique.

## 2. Escritório vivo

- `WorldApi.setCalls?(calls: ReadonlyMap<string, number>)`, opcional e aditivo como `setDismissed`. No `Sim`, agente
  chamado e parado (`idle`/`done`) usa o modo `wait`; trabalhando, continua. A placa soma por sala. `AgentInfo` e
  `RoomActivity` não mudam, então nada disso sai da página.
- `WorldApi.onPick?(cb)`: só clique no cenário (o `select()` da lista lateral não dispara). Com pendência, abre a janela
  por cima do cartão.
- Entrega: quando a execução de um agente some de `live-runs`, a fonte lê a issue daquela execução; `done` ou
  `in_review` vira "Entregou: <título>" no lugar do "Concluiu em". Uma leitura por fim de execução; se falhar ou a issue
  seguir aberta, fica o texto de hoje.
- Cartão: `GET /api/team/work/:officeId` devolve abertas (até 5 e o total lido) e a última concluída, com a chave da
  pessoa e a mesma conferência de `runLog` mais `sees()`. `SocialSection` esconde carteira, placar e extrato no agente do
  Paperclip.

## 3. Mural e rotinas

**Mural (`server/team/board.ts`, `client/src/ui/board.ts`)**

- `GET /api/team/board`, só `adminOf` por conta, conferido de novo depois das leituras. Lê `goals` e
  `issues?view=index` (abertas, e concluídas nos últimos 7 dias); **não** lê `/dashboard`, que traz custo e orçamento.
  Resposta montada campo a campo. Cada parte falha sozinha.

**Rotinas (`server/team/routines.ts`, `client/src/ui/routine-editor.ts`)**

- Rotas `POST /api/team/agenda` (criar), `GET` e `POST /api/team/agenda/:ref` (ler para editar, gravar). Mesma sequência
  de `runRoutine`: origem, limite, papel, trava, releitura, registro da tentativa, conferência da chave, gravação.
- Papel: `operator` ou mais sobre o agente atual e sobre o novo. O agente vem como id do escritório e é resolvido pela
  fonte, na mesma empresa.
- **Criar** são duas chamadas, porque o `POST` não aceita horário: cria `paused`, depois um `PATCH` com `schedule` e
  `status: active` na mesma revisão. Antes de criar, procura uma rotina pausada, sem nenhum gatilho, com o mesmo título
  e agente, e a reaproveita: o reenvio termina a que ficou pela metade. O `draft` do clique trava a criação concorrente.
- `routines()` passa a mostrar rotina sem nenhum gatilho em "Pausadas ou sem horário".
- **Editar** é um `PATCH` com `baseRevisionId`; 409 devolve "a rotina mudou". `schedule` só vai quando há no máximo um
  horário ligado **e** ele mudou, porque o Paperclip desliga os outros horários ao recebê-lo.
- O servidor aceita só cron de cinco campos e fuso que o `Intl` conhece. O editor escreve diária, dias úteis, dias da
  semana e dia do mês; outra expressão aparece em texto e é preservada.

## Verificação

- Vitest com o Paperclip falso dos testes atuais: ordem, agente escondido pela ACL, `href` só para administrador, duas
  pessoas com listas diferentes, mural recusado a operador, resposta do mural sem custo, criação repetida, 409, vários
  horários, papel nos dois agentes.
- Navegador contra um servidor local com Paperclip falso. **Nenhuma gravação no Paperclip de verdade** sem pedido.
- Revisão independente com esforço alto (permissões e gravação remota).

## Constituição

| Princípio | Como fica |
|---|---|
| I. Fork pequeno | Módulos novos; ganchos em `world/api.ts`, `sim.ts`, `overlay.ts`, `social.ts`, `drawer.ts`, `ui/index.ts` |
| II. Isolamento por usuário | Pendências, trabalho e mural por pedido próprio; mão levantada só na página |
| III. Zero dependências | Nenhuma nova |
| Dados verdadeiros | `shared/world/` e `server/world/` não mudam |

## Fora, de propósito

Arquivar rotina, variáveis, gatilhos que não são de horário, progresso percentual das metas (o Paperclip não informa) e
prazo (não há campo).
