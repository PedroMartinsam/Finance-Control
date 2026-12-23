# 04 — Auditoria crítica (Agente 4), 1ª rodada

22/12/2026. Auditoria independente: não participei do desenvolvimento e nenhum código do projeto foi alterado.

## Veredito: **REPROVADO nesta rodada**

1 problema CRÍTICO e 1 ALTO em aberto. O núcleo (cálculos no banco, idempotência, RLS) resistiu a tudo que tentei. As falhas estão quase todas na tela.

| Severidade | Quantidade |
|---|---|
| CRÍTICO | 1 |
| ALTO | 1 |
| MÉDIO | 11 |
| BAIXO | 14 |

## 1. Método e o que foi executado

Ambiente: PostgreSQL 16 real, com bancos próprios (`ag4`, `ag4i`), e o simulador das APIs nas portas 8790 e 8791 (`JWT_EXP=5`). Telas no Chromium via Playwright. Scripts em `/home/claude/testenv/audit/`.

| Script | O que faz | Resultado |
|---|---|---|
| `db.test.mjs` (existente) | Testes do projeto, em banco novo | 146 passaram, 0 falharam |
| `rnd.mjs` | Modelo financeiro escrito por mim, em centavos, comparado com o banco em 50 mundos aleatórios: lançamentos, transferências, parcelas, estornos, pagamentos parciais e 7 pares de fechamento/vencimento, com meses curtos | 7.074 comparações, **0 divergências** (dívida, limite, faturas, vencimentos, receitas, despesas, saldo, patrimônio, previsto, a pagar, pagas) |
| `rep.mjs` | Relatório anual: totais, ano anterior, soma por mês e por categoria, maior despesa | Corretos |
| `edge.mjs` | Mudança de dias do cartão, datas manuais, recorrência, contas arquivadas, entradas inválidas, 20 mil lançamentos | A05 e A06; painel em 54 ms, relatório anual em 170 ms (medidos direto no banco) |
| `t1.py` | Edição de lançamentos pagos pela tela | A01, A03 |
| `t2.py` | Duplo clique, Enter repetido, resposta perdida e reenvio, duas abas, avisos | Nenhum lançamento duplicado; A02, A09, A14, A15 |
| `t3.py`, `t4.py` | Sessão expirada no meio do formulário, senha errada, logout, logout sem rede, recuperação de senha, link expirado | Formulário preservado; A12, A24 |
| `t5.py` | HTML malicioso em conta, categoria, cartão, meta, descrição e observação, em todas as telas; endereços adulterados; busca; CSV; JSON; CSP | Nenhuma execução, nenhuma `<img>` injetada; A08, A22 |
| `t6.py`, `t7.py`, `t8.py` | 320/390/768/1024/1360 px, contraste, nomes acessíveis, teclado, foco, paginação e CSV com 2.345 linhas | A04, A07, A10, A16, A17 |
| `t9.py`, `t10.py` | Primeiro uso no celular, valores inválidos, cartão, parcelas, estorno, "esta e as próximas", metas, limite | A11, A18, A19, A20, A23 |
| `t11.py` | Segundo usuário e `anon` por HTTP em 15 tabelas/views e nas RPCs; escrita direta do dono | Isolamento e guarda sem falhas |
| `t12.py` | README: cópia em subpasta, configuração dos 3 arquivos, servidor estático | Funciona; a tela avisa quando falta a CSP. A13 |

## 2. Problemas

**Como** indica a prova: *Reproduzido* (executei) ou *Código* (só leitura).

### CRÍTICO

| ID | Onde | Reprodução | Obtido × esperado | Sugestão | Como |
|---|---|---|---|---|---|
| A01 | `js/components/entry-form.js`: linhas 197 (condição `t.paid_on !== t.event_date`) e 119 | Receita **prevista para hoje**, 400,00, sem recorrência. Receber hoje por 420,00. Abrir em Movimentações, mudar **só a descrição** e salvar. Variante: receita prevista para 19/12, recebida em 21/12 por 420,00; corrigir a data para 18/12 | Obtido: `paid_amount` vira 400,00 **sem aviso** e o saldo cai 20,00. Na variante, muda também `paid_on` de 21/12 para 18/12. O formulário mostra 400,00 enquanto a lista mostra 420,00, sem campo para o valor recebido. Esperado: o valor e a data reais só mudam se o usuário mudar | Mostrar "Recebido em/Pago em" e "Valor recebido/pago" sempre que `paid_amount ≠ amount` ou `paid_on ≠ event_date`, com ou sem vencimento. Nunca enviar `null` nesses campos ao editar algo já pago com valores próprios | Reproduzido |

Classifiquei como crítico pela definição do pedido ("compromete os dados"): um dado financeiro muda em silêncio. O alcance é limitado a lançamentos pagos **sem vencimento** com valor ou data diferentes do previsto.

### ALTO

| ID | Onde | Reprodução | Obtido × esperado | Sugestão | Como |
|---|---|---|---|---|---|
| A02 | `js/components/ui.js:16` (`fail`), `css/components.css:66`, `entry-form.js:206` e botões extras em `cards.js` e `planning.js` | No celular (390 px), abrir uma compra que tem estorno → Excluir → confirmar. O mesmo ocorre ao excluir cartão em uso | O erro vai para um aviso **atrás** da janela modal. No celular a janela cobre tudo: a pessoa toca e **nada acontece**. No desktop fica escurecido e sem clique. Vale para qualquer erro de Excluir, Desfazer, Cancelar e Arquivar, inclusive queda de rede. Esperado: ver o motivo | Mostrar o erro no `.form-error` da janela aberta, ou mover a região de avisos para dentro do `<dialog>` do topo (ou usar `popover`) | Reproduzido; queda de rede: Código |

### MÉDIO

| ID | Onde | Reprodução | Obtido × esperado | Sugestão | Como |
|---|---|---|---|---|---|
| A03 | `entry-form.js:119` | Conta de 100,00 paga por 100,00. Editar o valor grande para 130,00 e salvar | Diz "Lançamento atualizado", mas `paid_amount` segue 100,00: saldo, lista e relatórios não mudam. Esperado: acompanhar, se os dois eram iguais | Sincronizar "Valor pago" enquanto for igual ao previsto, ou rotular "Valor previsto" | Reproduzido |
| A04 | `css/responsive.css:2`, tabela `.entries` | Movimentações de 761 a pelo menos 820 px (tablet em pé); a 900 px já cabe | Rolagem horizontal da página: 119 px a 761, 112 a 768, 60 a 820. Valor cortado, editar e excluir fora da tela. Esperado: caber | Usar a versão em lista até cerca de 900 px | Reproduzido |
| A05 | `003_functions.sql:203, 384` | Cartão fecha dia 5, sem compras na fatura de dezembro. Em 22/12, mudar fechamento para 28. Lançar compra de hoje | Cria a fatura de **dezembro**, já encerrada, com fechamento 28/12 e vencimento 08/01; a aberta (fecha 05/01) vira "futura". A tela promete que os dias só valem para as faturas seguintes à atual. Com linha de dezembro existente, o cálculo é correto | Gravar também a fatura anterior com os dias antigos ao congelar a aberta | Reproduzido |
| A06 | `003_functions.sql:388-391` | "Ajustar datas" da fatura de fevereiro para 13/02 e 22/02. Depois mudar **só o limite** (ou o nome) do cartão | As datas voltam a 10/02 e 17/02 sem aviso | Recalcular só se `closing_day` ou `due_day` mudou | Reproduzido |
| A07 | `js/pages/movements.js:40-41` | "Escolher datas" e digitar a data pelo teclado | A tela redesenha após o primeiro trecho: o intervalo fica 01/01/2026 a 31/12/2026, o foco vai para o `body` e o resto da digitação se perde. Com o calendário funciona | Aplicar no `blur`, no Enter ou com um botão "Aplicar" | Reproduzido |
| A08 | `js/services/transactions.js:11` | Buscar `guarana` com "Guaraná" cadastrado | Nada encontrado. É o exemplo do próprio pedido | Coluna de busca sem acentos (`unaccent` ou `translate`) na view | Reproduzido |
| A09 | `js/app.js:105` | Em Movimentações, ativar "Ir para o conteúdo" e salvar um lançamento | O endereço vira `#conteudo` e a tela muda para o Painel, perdendo os filtros | Interceptar o clique e só focar o `main` | Reproduzido |
| A10 | `js/app.js:65` | Teclado: "Mês anterior" ou seta no filtro Tipo | O foco cai no `body` a cada mudança; é preciso percorrer o menu de novo. A seta aplica o filtro já no primeiro item | Guardar e devolver o foco ao controle equivalente após redesenhar | Reproduzido |
| A11 | `entry-form.js:115` e `submit` | "Já paguei" (padrão), 39,90 hoje, Repetir todo mês, Salvar | "Situação" some e a ocorrência de hoje nasce **pendente**: o saldo não cai e o aviso não informa | Manter a pergunta para a primeira ocorrência, ou avisar que ela ficou pendente | Reproduzido |
| A12 | `js/utils/errors.js:12, 27` | Sessão revogada com formulário aberto → Salvar | O login aparece e nada se perde, mas o formulário mostra "Sem permissão. Confira se os quatro arquivos SQL foram executados", que continua lá após entrar | Tratar 42501 sem sessão como sessão expirada; limpar o erro após o novo login | Reproduzido |
| A13 | `js/components/pay.js`, `003_functions.sql:545` | Compra de 300 em 3x. Abrir "Pagar" da mesma fatura em duas abas e confirmar nas duas | Dois pagamentos de 100,00; o segundo abate da fatura seguinte, sem aviso. O pedido exige evitar registros duplicados em pagamentos | Enviar o saldo em aberto que a tela viu e recusar (`DESATUALIZADO`) se mudou | Reproduzido |

### BAIXO

| ID | Onde | Problema | Sugestão | Como |
|---|---|---|---|---|
| A14 | `planning.js:23` (`openAdd`), `store.js:29` | Meta de 2.000: somar 100 em duas abas dá 2.100, não 2.200. Contas e categorias também não detectam aba velha | Conferir `updated_at` no filtro do update | Reproduzido (meta); Código (demais) |
| A15 | `errors.js:12`, `planning.js:19` | Resposta perdida ao criar meta ou conta e reenvio: "Já existe um item com este nome", embora tenha salvo. Não duplica | Tratar repetição do mesmo `id` como sucesso | Reproduzido |
| A16 | `css/responsive.css`, `.entries` | Descrição longa sem espaços (95 letras) alarga a página em 485 px no celular | `min-width: 0` e `overflow-wrap: anywhere` | Reproduzido |
| A17 | `css/responsive.css:9` | A 320 px, "Movimentações" fica cortado sob o botão +, e as datas em Próximas contas quebram no meio ("25/12/2 026") | Rótulo curto; valor abaixo da descrição | Reproduzido |
| A18 | `entry-form.js` (`f.invoice`, `p_first_ref_month: running`) | "Já começou antes": o campo Fatura segue visível, mostra "02/10/2026 (sugerida)" e é **ignorado**; a 1ª parcela foi para 02/01/2027, que é o certo | Esconder o campo, ou mostrar e respeitar a fatura da próxima parcela | Reproduzido |
| A19 | `planning.js:46` | Meta com 9.999 de 10.000 mostra "100%" e "Faltam R$ 1,00" | Arredondar para baixo | Reproduzido |
| A20 | `dashboard.js:39, 49` | Mês sem receita diz "tudo recebido"; mês futuro com conta pendente diz "Nenhuma movimentação neste mês" | Ajustar os textos | Reproduzido |
| A21 | `movements.js:35` | O PostgREST real responde 416 (PGRST103) a página além do total; o simulador devolve lista vazia. `?p=3` antigo mostra erro em vez de voltar à página 1 | Tratar PGRST103 como página vazia | Reproduzido com resposta 416 forjada |
| A22 | `movements.js` (`render`) | `?de=2026-02-31` no endereço dá tela de erro sem saída, pois "Tentar de novo" repete | Validar a data | Reproduzido |
| A23 | `js/app.js` (`hashchange`), `ui.js` | Voltar do celular com formulário aberto troca a tela por trás e o deixa aberto | Fechar a janela ao voltar | Reproduzido |
| A24 | `js/login.js` | F5 na tela de nova senha entra no sistema sem trocá-la | Lembrar o modo recuperação na sessão da aba | Reproduzido |
| A25 | `movements.js:54` | No CSV, transferência, pagamento de cartão e dívida anterior saem positivos: somar a coluna Valor não dá o resultado | Colunas de receita e despesa separadas, ou documentar | Código |
| A26 | `entry-form.js` (`removeEntry`) | A arquitetura (seção 1) diz que a tela avisa ao excluir compra de fatura paga. Não avisa | Incluir o aviso | Código |
| A27 | `js/services/api.js` (`fetchAll`) | Se o projeto Supabase tiver "Max rows" abaixo de 1.000, a leitura para na primeira página e CSV e cópia JSON saem **incompletos sem aviso** | Avançar pelo número de linhas recebidas até vir vazio; citar no README | Código |

## 3. Matriz de requisitos

| Item | Situação | Evidência |
|---|---|---|
| 5.1 Painel, 10 indicadores, filtro de mês e ano | Atende | `rnd.mjs`, telas; textos em A20 |
| 5.2 Receitas | **Parcial** | Campos e categorias presentes; A01 |
| 5.3 Despesas e categorias | **Parcial** | Campos completos; criar, editar e excluir categoria testados; A03 |
| 5.4 Contas futuras, status, recorrência, sem duplicidade | Atende, com ressalva | Duas abas pagando a mesma conta: 1 registro; A11 |
| 5.5 Cartões, faturas, parcelas, sem dupla contagem | Atende, com ressalvas | Pagar fatura não altera despesas; A05, A06, A13, A18 |
| 5.6 Histórico, busca, filtros, editar, excluir | **Parcial** | Tudo existe; A01, A04, A07, A08 |
| 5.7 Planejamento | Atende | Exemplo do pedido: 20% e faltam 8.000; A14, A19 |
| 5.8 Relatórios mensal e anual, CSV | Atende | Totais conferidos; 2.345 linhas exportadas sem perda nem repetição |
| 6 Design e responsividade | **Parcial** | Contraste AA e nomes acessíveis sem falhas nas 7 telas a 1360 px e no formulário; A02, A04, A17 |
| 7 Banco (10 requisitos) | Atende | UUID, FKs compostas, índices, RLS em 10 tabelas, `numeric(14,2)`, migrations iguais ao `install.sql`. `profiles` e `bills` dispensadas com justificativa |
| 8 Segurança | Atende | Login, logout (inclusive sem rede), RLS, guarda, CSP, sem `innerHTML`, sem chave secreta; A12 |
| 9 Organização | Atende | Módulos por pasta; `dashboard.html` dispensado com justificativa |
| **12** Login e logout | Atende | `t3.py`, `t4.py` |
| 12 Dados no Supabase | Atende no simulador | F5 preserva dados e filtros; falta confirmar em projeto real |
| 12 Receitas e despesas cadastradas | Atende | `t9.py` |
| 12 Contas futuras e recorrências | Atende | `t10.py`, `edge.mjs` |
| 12 Cartões e parcelas | Atende, com ressalvas | A05, A06, A13 |
| 12 Painel com dados reais | Atende | Somas feitas no banco |
| 12 Filtros | **Parcial** | A07, A08 |
| 12 Relatórios corretos | Atende | `rnd.mjs`, `rep.mjs` |
| 12 Celular | **Parcial** | A02 |
| 12 RLS validado | Atende no PostgreSQL real | `t11.py` |
| 12 Sem erros críticos | **Não** | A01 |
| 12 Sem erros altos | **Não** | A02 |
| 12 Agente 4 aprova | **Não** | Corrigir A01 e A02 e pedir nova auditoria |

## 4. O que não pôde ser verificado

- **Projeto Supabase real:** PostgREST, GoTrue, limites de envio, e-mail de recuperação, bloqueio de novos cadastros, Security Advisor e pausa do plano gratuito.
- **GitHub Pages real:** testei em subpasta, com servidor estático comum.
- **Busca com maiúsculas acentuadas:** `GUARANÁ` não acha `Guaraná` aqui porque os bancos de teste usam collation `C`; com `C.utf8` o mesmo `ilike` funciona. Não contei como defeito do projeto.
- **Navegadores:** só Chromium. Safari, Firefox, celular físico e leitor de tela não foram testados.
- **CSV no Excel:** conferi bytes, BOM, separador e neutralização de fórmulas, sem abrir no programa.
- **Acessibilidade fora de 1360 px:** o contraste das telas foi medido só nessa largura; nas demais, só no formulário de lançamento.

---

# 2ª rodada

22/12/2026. Bancos recriados a partir das migrations e do `install.sql` atuais. Reproduzi de novo os itens da 1ª rodada e procurei regressões. Nenhum código do projeto foi alterado (conferido por comparação de pastas).

## Veredito: **REPROVADO nesta rodada**

O CRÍTICO (A01) e o ALTO (A02) da 1ª rodada estão resolvidos. As correções de A13 e A14 criaram um **ALTO novo (A28)**, que impede pagar o cartão em uso normal com dois aparelhos.

Abertos: 0 CRÍTICO, 1 ALTO, 1 MÉDIO, 6 BAIXO.

## Execução

| Verificação | Resultado |
|---|---|
| `db.test.mjs` | 152 passaram, 0 falharam |
| `rnd.mjs`, sementes 7, 2024 e 555 | 10.620 comparações, 0 divergências |
| `rep.mjs` (relatório anual) | Correto |
| `t11.py` (segundo usuário, `anon`, escrita direta) | Sem falhas |
| `t5.py` (HTML malicioso, CSP, CSV) | Nenhuma execução nem `<img>` injetada em 16 endereços; script inline e fetch externo bloqueados; CSV correto |
| Novos: `r2a.py` a `r2d.py` | Itens abaixo |

## Itens da 1ª rodada

| Item | Situação | Evidência |
|---|---|---|
| A01 | **Resolvido** | 420 recebidos continuam 420 ao mudar descrição ou data; "Valor recebido" aparece e é editável |
| A02 | **Resolvido** | Estorno vinculado e queda de rede aparecem dentro da janela, a 390 e 1360 px; com sessão expirada, o erro some após entrar |
| A03 | **Resolvido** | 100→130 leva o pago a 130; se o pago já era diferente, é mantido e a tela explica |
| A04 | **Resolvido** | 0 px de sobra no Histórico de 761 a 1100 px |
| A05 | **Resolvido no caso relatado** | Compra de hoje vai para a fatura aberta. Restos em A29 e A30 |
| A06 | **Resolvido** | Datas manuais preservadas ao mudar o limite |
| A07 | **Resolvido** | Digitação livre, com "Aplicar" ou Enter; intervalo invertido é recusado |
| A08 | **Resolvido** | `guarana`, `GUARANÁ`, `acao`, `pao de acucar`. Resto em A31 |
| A09 | **Resolvido** | Endereço e filtros mantidos |
| A10 | **Resolvido** | Foco volta ao botão de mês e ao filtro Tipo |
| A11 | **Resolvido** | Despesa e receita, inclusive com data passada. Antes do início da conta é recusado sem gravar nada |
| A12 | **Resolvido** | "Sua sessão terminou", com o formulário preservado |
| A13 | **Resolvido, com regressão** | Segunda aba não paga em dobro. Parcial seguido de outro funciona; reenvio após resposta perdida não duplica. Ver A28 |
| A14 | **Resolvido, com regressão** | Nada mais é sobrescrito. Ver A28 |
| A15 | **Resolvido** | Meta, conta e categoria: reenvio conclui e grava uma vez |
| A16 | **Resolvido no Histórico** | Texto de 100 letras quebra a linha. Resto em A33 |
| A17 | **Resolvido** | 320 px sem corte na barra inferior |
| A18 | **Resolvido** | Campo Fatura escondido; 7 parcelas a partir de 17/01/2027 |
| A19 | **Resolvido** | 99,9% |
| A20 | **Resolvido** | "nada registrado" na tela; "Este mês ainda não começou" lido no código |
| A21 | **Resolvido** | 416 volta à primeira página |
| A22 | **Resolvido** | Data inválida cai no mês atual |
| A23 | **Resolvido** | Voltar fecha a janela; se há texto, pergunta antes. Resto em A34 |
| A24 | **Resolvido** | F5 continua em "Criar nova senha" |
| A25 | **Resolvido** | Colunas "Conta como receita" e "Conta como despesa" |
| A26 | **Resolvido** | Aviso de crédito ao excluir compra de fatura paga |
| A27 | **Resolvido (código)** | `fetchAll` avança pelo que recebeu; não executei com "Max rows" menor |

## Problemas novos

| ID | Severidade | Onde | Reprodução | Obtido × esperado | Sugestão |
|---|---|---|---|---|---|
| A28 | **ALTO** | `js/components/pay.js:40`, `js/services/api.js:41`, `js/utils/errors.js:6` | Deixar o sistema aberto no computador. No celular, lançar uma compra de 10,00 no cartão. No computador, ir ao Painel, voltar a Cartões e pagar a fatura | A tela **já mostra** a fatura nova (110,00), mas o pagamento é recusado: "Feche e abra de novo para ver a versão atual". Fechar, reabrir e trocar de tela não resolve; falhou 3 vezes em 3. Só F5 resolveu, e a mensagem não diz isso. O mesmo laço ocorre em contas (lista continua antiga) e em "Somar" na meta. Causa: o valor enviado vem de `store`, que não é relido ao navegar. Antes da correção o pagamento funcionava | Ao receber `DESATUALIZADO`, chamar `refresh()` e redesenhar; e reler o saldo do cartão ao abrir "Pagar" |
| A29 | **MÉDIO** | `003_functions.sql` (`save_card`) | Cadastrar cartão com fechamento 5 por engano e corrigir na hora para 28, sem nenhuma compra | Congela faturas com os dias errados (05/12 e 05/01). Compra de hoje vai para vencimento 12/01 em vez de 08/01. "Ajustar datas" permite corrigir à mão | Sem compras nem pagamentos, não congelar e apagar as faturas vazias |
| A30 | BAIXO | `003_functions.sql` (`save_card`, `ref_for`) | Fechamento 5→28; compra retroativa de 10/11 | Usa os dias novos (fecha 28/11, vence 08/12), porque só as duas últimas faturas são congeladas | Aceitar e documentar, ou congelar sob demanda |
| A31 | BAIXO | `002_security.sql:12` (`app.fold`) × `transactions.js` (`fold`) | Buscar `Ångström` ou `Dvořák` escrito igual ao cadastro | Nada encontrado: a tela remove o sinal e o banco não. Na 1ª versão, sem essa remoção, o texto era buscado como digitado. Português não é afetado | Usar a mesma regra nos dois lados: decompor em NFD e remover os sinais |
| A32 | BAIXO | `003_functions.sql:297` | Criar recorrência, perder a resposta, mudar descrição, quantidade ou situação e reenviar | Diz "criada, com a primeira pendente", mas o banco mantém a primeira versão: paga, 3 vezes, nome antigo | Comparar todos os campos e devolver `JA_REGISTRADO` |
| A33 | BAIXO | `js/pages/planning.js`, `.between` | Meta com 60 letras sem espaços | Página alarga (532 px a 320; 87 px a 1021). Nome comum, com espaços, cabe | `min-width: 0` e `overflow-wrap: anywhere` |
| A34 | BAIXO | `js/app.js` | (a) Voltar na primeira tela da aba com formulário preenchido; (b) Voltar com "Entre de novo" sobre um formulário | (a) Sai do site e perde o texto; (b) faz logout e perde o texto, sem perguntar | (a) `beforeunload` com formulário alterado; (b) confirmar antes de sair |
| A35 | BAIXO | `entry-form.js` (`act`) | Duplo clique em "Excluir" numa compra | Abre duas confirmações; após a primeira excluir, a segunda fica na tela sobre um item que não existe mais. Não há dano aos dados | Travar o botão, como em `guarded` |

A28 a A35 foram reproduzidos. Observação sem ID: editar uma conta, perder a resposta e reenviar mostra "alterado em outra aba", embora a edição tenha sido salva; cai no mesmo laço de A28.

## Matriz: o que mudou

| Item | Antes | Agora |
|---|---|---|
| 5.2 Receitas | Parcial | Atende |
| 5.3 Despesas | Parcial | Atende |
| 5.4 Contas futuras | Atende, com ressalva | Atende |
| 5.5 Cartões | Atende, com ressalvas | **Parcial** (A28, A29) |
| 5.6 Histórico | Parcial | Atende (A31 é BAIXO) |
| 5.7 Planejamento | Atende | Atende, com ressalva (A28 em "Somar") |
| 6 Design e responsividade | Parcial | Atende (A33 é BAIXO) |
| 12 Filtros | Parcial | Atende |
| 12 Celular | Parcial | Atende no Chromium |
| 12 Sem erros críticos | Não | **Sim** |
| 12 Sem erros altos | Não | **Não** (A28) |
| 12 Agente 4 aprova | Não | **Não**: corrigir A28 e pedir nova verificação |

O que não pôde ser verificado continua igual à 1ª rodada (seção 4), exceto a busca por `GUARANÁ`, que agora funciona também com collation `C`.

---

# 3ª rodada

22/12/2026. Rodada focada em A28 a A35 e nas áreas alteradas. Bancos recriados a partir das migrations e do `install.sql`.

## Veredito: **APROVADO**, com pendências

Não há CRÍTICO nem ALTO aberto. Restam **1 MÉDIO** (A36) e **4 BAIXO** (A37 a A40), mais A30, aceito e documentado. Recomendo corrigir A36 antes do uso com dois aparelhos: ele permite registrar o mesmo pagamento de cartão duas vezes.

A aprovação vale para o ambiente testado (PostgreSQL real, simulador das APIs e Chromium). O projeto Supabase real ainda depende do `CHECKLIST.md`.

## Execução

| Verificação | Resultado |
|---|---|
| `db.test.mjs` | 158 passaram, 0 falharam |
| `rnd.mjs`, sementes 7, 31 e 4242 | 10.586 comparações, 0 divergências |
| `t11.py` | Segundo usuário, `anon` e escrita direta: sem falhas |
| `t5.py`, completo | HTML malicioso em 16 endereços: nada executado, nenhuma `<img>` injetada; CSP bloqueando; CSV e JSON corretos |
| Novos: `r3.mjs`, `r3a.py`, `r3b.py` | Itens abaixo |

## A28 a A35

| Item | Situação | Evidência |
|---|---|---|
| A28 | **Resolvido** | Cenário original paga 110,00 na primeira tentativa. Em conta e meta, a tela se atualiza sob a janela, o digitado é mantido e reabrir funciona |
| A29 | **Resolvido** | Cartão sem compras usa os dias corrigidos, mesmo com duas correções seguidas. Crédito de pagamento antigo não se perde |
| A30 | **Aceito** | Documentado no README |
| A31 | **Resolvido** | `Ångström`, `DVOŘÁK`, `nandu`, coreano; 93 ms em 20 mil lançamentos |
| A32 | **Resolvido** | Reenvio igual conclui; mudar descrição, notas, forma, fim ou situação dá `JA_REGISTRADO` |
| A33 | **Resolvido** | Sem sobra de 320 a 1360 px com nome de 60 letras |
| A34 | **Resolvido** | "Sair do sistema?" antes de perder o formulário; desistir mantém tudo. Recarregar com formulário sujo pede confirmação; limpo, não |
| A35 | **Resolvido** | Duplo clique abre uma só confirmação |

## Mudança no teste A05

O **comportamento** mudou de forma legítima: num cartão que nunca teve compra não há fatura a preservar. Conferi à parte o caso que importa (compra em setembro, sem fatura de dezembro, mudança de dias): a fatura fechada continua fechada e a compra de hoje vai para a aberta.

O **teste**, porém, deixou de proteger essa regra. A compra adicionada, de 20/11, cria ela mesma a fatura de dezembro. Retirei de um banco à parte a linha que congela a fatura anterior e os 158 testes continuaram passando (A38).

## Problemas novos, todos reproduzidos

| ID | Severidade | Onde | Reprodução | Obtido × esperado | Sugestão |
|---|---|---|---|---|---|
| A36 | **MÉDIO** | `js/components/pay.js` (`openPayCard`) | Duas abas em Cartões mostrando a mesma fatura de 100,00. Pagar na primeira. Na segunda, sem recarregar, tocar em Pagar e confirmar | Dois pagamentos de 100,00, sem aviso; o segundo abate de outra fatura. A janela relê o saldo do cartão, o que faz a proteção passar, mas sugere o valor **antigo** da tela. Regressão parcial de A13: com as duas janelas já abertas, a proteção funciona | Depois do `refresh()`, comparar o saldo com o que a tela mostrava; se mudou, redesenhar e avisar, ou recalcular a sugestão e mostrar o saldo em aberto na janela |
| A37 | BAIXO | `js/services/api.js` (`update`), `planning.js` (`openAdd`) | Meta em 2.150; somar 100 em duas abas | Fica 2.250, e as duas dizem "Progresso atualizado". Com valores diferentes a proteção funciona. Volta de A14 num caso específico; não afeta saldos | Em "Somar", não aceitar "já está igual" como sucesso, ou somar no banco |
| A38 | BAIXO | `tests/db.test.mjs:130` | Ver acima | O teste A05 passa mesmo sem a correção | Usar compra de meses antes, como 20/08, e conferir que não existe fatura de dezembro |
| A39 | BAIXO | `entry-form.js` (`openEntry`), `errors.js` | Excluir um lançamento em outro aparelho e tocar em Editar nele | "Não foi possível concluir. Tente de novo", e o item segue na lista | Tratar `PGRST116` como `NAO_ENCONTRADO` |
| A40 | BAIXO | `pay.js` e botões "Pagar" da fatura | Duplo clique em Pagar | Abre duas janelas iguais. Confirmar as duas não paga em dobro: a segunda é recusada | Usar `guarded` no botão |

## Situação consolidada

| Severidade | Abertos |
|---|---|
| CRÍTICO | Nenhum |
| ALTO | Nenhum |
| MÉDIO | A36 |
| BAIXO | A37, A38, A39, A40 |
| Aceito e documentado | A30 |

Todos os demais, de A01 a A35, estão resolvidos; A13 e A14 deixam os casos restantes descritos em A36 e A37.

**Matriz:** 5.5 Cartões passa a "Atende, com ressalva" (A36). 5.7 Planejamento segue "Atende" (A37 é BAIXO). "Sem erros críticos", "Sem erros altos" e "Agente 4 aprova": **Sim**.

**Continua sem verificação:** Supabase e GitHub Pages reais, e-mail de recuperação, Safari, Firefox, celular físico, leitor de tela e abertura do CSV no Excel.

---

# Nota do desenvolvimento, posterior à 3ª rodada

Escrita pelo CTO, **não** pelo Agente 4. Os cinco itens que sobraram foram corrigidos e conferidos por mim:

| Item | Correção | Conferência |
|---|---|---|
| A36 | Se o saldo do cartão mudou desde que a tela foi desenhada, o sistema redesenha, avisa e não abre o pagamento | Duas abas: a segunda foi avisada e passou a sugerir o valor novo |
| A37 | "Somar" na meta recusa sempre que outra aba já somou | Leitura do código |
| A38 | O teste usa compra de 20/08 e confere que não há fatura de dezembro | Retirando a correção do banco, o teste falha; com ela, passa |
| A39 | Registro já excluído mostra "não existe mais" e a lista é atualizada | Reproduzido em duas abas |
| A40 | Clique duplo em Pagar abre uma janela só | Reproduzido |

`db.test.mjs`: 159 passaram, 0 falharam.
