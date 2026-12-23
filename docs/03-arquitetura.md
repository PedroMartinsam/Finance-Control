# 03 — Arquitetura definitiva (Agente 3)

22/12/2026. Referência para a implementação; em conflito com 01, 02 ou 02a, vale este documento.
**[T]** = testei em PostgreSQL 16 local descartável ou inspecionando os pacotes. O resto é decisão de projeto ou vem das pesquisas. Nada foi testado em um projeto Supabase real.

## 1. Decisões sobre as pesquisas

| Tema | Agente 1 × Agente 2 | Decisão |
|---|---|---|
| Fatura = transferência; parcelas mês a mês; atraso derivado; âncora 31→28→31 | Concordam | **Aceito** |
| Metas, limite, patrimônio, comparativos | "Depois" × obrigatórios | **Agente 2**: entram na v1 |
| Limite mensal | Por categoria × geral | **Só geral.** Por categoria não foi pedido |
| Pagar em um toque | Sim × não | Um toque abre confirmação preenchida |
| Ocorrência excluída volta (I1) | Cancelar em vez de excluir | Resolvo com o contador `next_n`: cada ocorrência é gerada uma única vez. Excluir e cancelar ficam seguros |
| Pagamento parcial | Ambos ligam o pagamento a uma fatura | **Rejeito.** O banco debita um valor só para resto antigo + fatura nova. O pagamento pertence ao **cartão** e quita da fatura mais antiga para a mais nova (6.3) |
| Compra em fatura paga (I8) | Bloquear exclusão | **Rejeito o bloqueio.** Com a regra acima os saldos se recalculam. A tela avisa e pede confirmação |
| Ativos manuais com valor por data | Sugerido | **Fora da v1.** O pedido exige evolução do patrimônio, não inventário de bens. Vira "Patrimônio financeiro": contas, inclusive investimento, − cartões. Extensão futura: uma tabela `asset_values(name, date, amount)` |
| Ajuste de saldo | Tipo próprio | Fora: corrigir o saldo inicial ou lançar receita/despesa "Ajuste" |

**Sobre as decisões do CTO:** todas mantidas, com quatro correções.
1. `SECURITY INVOKER` sozinho **não** impede escrita direta: a RPC só funciona se o usuário tiver grant na tabela, e o grant também abre o REST. Falta o trigger-guarda (4.3).
2. O sinal da guarda deve ser ligado com `set_config` **no corpo** da função. A cláusula `SET app.x` em `CREATE FUNCTION` falha para dono não superusuário [T].
3. FKs entre tabelas do usuário usam `NO ACTION`, não `RESTRICT`: a verificação ocorre no fim do comando, e apagar o usuário no Auth não depende da ordem das cascatas.
4. "Fora do cartão, tudo é um lançamento só": conta a pagar **não** tem tabela própria (3.2).

## 2. Arquitetura

Navegador (GitHub Pages) → HTTPS → Supabase Auth + PostgREST → Postgres. Não há servidor próprio. A proteção real é RLS; a checagem de sessão na tela é só usabilidade.

- `index.html` (app, rotas `#/painel` etc.) e `login.html` (entrar, recuperar e definir senha). `dashboard.html` é dispensado: painel é rota. Hash evita 404 no Pages.
- **Só caminhos relativos** (`./js/app.js`), por causa de `/repo/`. Incluir `.nojekyll`.
- `vendor/supabase.js` (UMD 2.121.0) e `vendor/chart.umd.min.js` (4.6.3) por `<script defer src>` antes do módulo. Ambos têm build UMD em arquivo único e não contêm `eval` nem `new Function` [T].
- Auth: fluxo `implicit` (padrão da biblioteca [T]) com `redirectTo` = URL absoluta de `login.html`. Só ali `detectSessionInUrl: true`; em `index.html`, `false`, para não disputar o hash com as rotas. O PKCE exigiria abrir o e-mail no mesmo navegador.
- `js/config/supabase.js`: URL e chave `sb_publishable_`. A URL se repete no `connect-src` da CSP dos dois HTML; o README deve dizer isso.
- Pastas: `js/{config,services,components,pages,utils}`, `css/`, `vendor/`, `database/migrations/` numeradas (`001_schema`, `002_security`, `003_functions`, `004_views_reports`).

## 3. Esquema (10 tabelas)

### 3.1 Convenções
- Toda tabela: `id uuid PK default gen_random_uuid()`, `user_id uuid not null default auth.uid()` → `auth.users` **on delete cascade**, `created_at`, `updated_at timestamptz` (trigger), `unique (user_id, id)`.
- "FK→x" = FK composta `(user_id, col)` → `x(user_id, id)`, `NO ACTION`, salvo indicação.
- Dinheiro `numeric(14,2)`; datas `date`; nomes com `btrim` de 1 a 60; descrição 1 a 120; notas até 500.
- **O `id` é a chave de idempotência:** o cliente o gera ao abrir o formulário e o reutiliza em todo reenvio.

**Descartadas do pedido:** `profiles` (nada a guardar além do Auth) e `bills` (abaixo). As demais ficam, com `installments` chamada `credit_card_installments`.

### 3.2 Por que não há `bills`
Conta a pagar é uma despesa pendente. Pagar **atualiza a mesma linha**, então a duplicidade é impossível por construção, não por disciplina.

### 3.3 Tabelas

**accounts**: `name`; `type` in (checking, savings, cash, investment, other); `opening_balance` default 0 (pode ser negativo); `opening_date` not null; `is_available bool` default true (false para reserva/investimento); `archived_at`. Unique `(user_id, lower(name))`.

**categories**: `name`; `kind` in (income, expense), imutável; `color` `^#[0-9a-f]{6}$`; `icon` ≤30; `archived_at`. Unique `(user_id, kind, lower(name))`.

**transactions** (receita, despesa, transferência, pagamento de cartão)

| Coluna | Regra |
|---|---|
| `kind` | income, expense, transfer, card_payment |
| `description`, `notes` | se vazia, a RPC usa o nome da categoria |
| `amount` | > 0; valor previsto |
| `event_date` | not null; data da compra ou do recebimento |
| `due_date` | null; preenchida = é "conta" |
| `status` | pending, paid, cancelled |
| `paid_on`, `paid_amount` | null; `paid_amount` > 0 |
| `account_id` | not null, FK→accounts |
| `to_account_id` | FK→accounts |
| `card_id` | FK→credit_cards |
| `category_id` | FK→categories |
| `payment_method` | null ou pix, debit, cash, boleto, bank_transfer, other |
| `recurring_id`, `occurrence_date` | FK→recurring_transactions; data original, imutável |
| `competence_date` | gerada stored: `coalesce(due_date, event_date)` |
| `effective_amount` | gerada stored: `coalesce(paid_amount, amount)` |

Checks:
- `(status='paid') = (paid_on is not null and paid_amount is not null)` e `(paid_on is null) = (paid_amount is null)`.
- income/expense: categoria obrigatória; `to_account_id` e `card_id` nulos.
- transfer: `to_account_id` obrigatório e ≠ `account_id`; categoria, cartão e vencimento nulos; status paid.
- card_payment: `card_id` obrigatório; categoria, destino e vencimento nulos; status paid.
- expense pending ⇒ `due_date` not null.
- `(recurring_id is null) = (occurrence_date is null)`.

Unique `(recurring_id, occurrence_date)`. Índices: `(user_id, competence_date desc, id)`; `(user_id, account_id, paid_on)`; `(user_id, to_account_id)` e `(user_id, card_id)` parciais not null; `(user_id, category_id)`; `(user_id, due_date) where status='pending'`.

**recurring_transactions**: `kind` in (income, expense); `description`, `amount` > 0, `category_id` FK; `account_id` **ou** `card_id` (exatamente um; cartão só em expense); `payment_method`; `frequency` in (weekly, monthly, yearly); `start_date` (âncora); `end_date` null; `next_n int` default 0 ≥ 0; `notes`. Nunca é excluída, só encerrada.

**credit_cards**: `name`; `credit_limit` ≥ 0; `closing_day` e `due_day` 1–31; `archived_at`. Unique `(user_id, lower(name))`.

**credit_card_invoices**: `card_id` FK→credit_cards **on delete cascade**; `ref_month` (dia 1 do **mês do fechamento**, chave interna); `closing_date`; `due_date` ≥ `closing_date`. Unique `(card_id, ref_month)`. **Sem status nem total.** Na tela: "Fatura que vence em 17/01/2027".

**credit_card_purchases**: `card_id` FK; `kind` in (purchase, refund, opening); `description`; `category_id` (nula só em opening); `purchase_date`; `total_amount` > 0 (soma do que foi lançado); `installments_total` 1–72; `first_installment` entre 1 e o total; `refund_of` FK→purchases (obrigatório só em refund); `recurring_id`/`occurrence_date` como acima, com o mesmo unique; `notes`. Índices `(user_id, card_id, purchase_date)`, `(user_id, category_id)`, `(refund_of)`.

**credit_card_installments**: `purchase_id` FK **on delete cascade**; `invoice_id` FK→invoices; `number` ≥ 1; `amount` ≠ 0 (negativo em refund); `competence_date`. Unique `(purchase_id, number)`. Índices `(user_id, competence_date)`, `(user_id, invoice_id)`.

**financial_goals**: `name`; `target_amount` > 0; `current_amount` ≥ 0; `target_date` null; `archived_at`. Só marcação de progresso (I7).

**monthly_budgets**: `month` (check dia 1); `amount` null ou > 0. Unique `(user_id, month)`. Vale a linha de maior `month` ≤ mês consultado; `amount` nulo = sem limite dali em diante.

## 4. RLS, grants e triggers

1. RLS ativa nas 10 tabelas, uma policy cada: `for all to authenticated using ((select auth.uid()) = user_id) with check (idem)`.
2. `revoke all` de `public` e `anon` em tabelas, views e funções; idem nos default privileges. Conceder explicitamente a `authenticated`:
   - Escrita direta: `accounts`, `categories`, `financial_goals`, `monthly_budgets`: select, insert, delete e **update por coluna**, sem `id`, `user_id`, `created_at` nem `categories.kind`. Por isso o cliente usa insert/update nelas; upsert só em `monthly_budgets`, com `(user_id, month)`.
   - Demais seis: select, insert, update, delete, **com guarda**. Nunca TRUNCATE.
3. **Guarda** `app.guard_rpc()`, invoker, `before insert or update or delete` por linha nas seis tabelas: se `current_user = 'authenticated'` e `current_setting('app.via_rpc', true)` ≠ `'on'` → erro `ESCRITA_DIRETA`. Cada RPC de escrita começa com `perform set_config('app.via_rpc','on',true)`, que vale só naquela transação. Bloqueio direto, RPC liberada e novo bloqueio na transação seguinte: [T]. Cascatas rodam como dono e passam [T].
4. **Nunca criar em `public` função que repasse nome de configuração ou SQL do cliente:** ela abriria a guarda.
5. Helpers no schema `app`, não exposto na API, com `usage`/`execute` só para `authenticated`: `app.uid()` (erro `SEM_SESSAO` se nulo), `app.today()` = `(now() at time zone 'America/Sao_Paulo')::date`, `app.invoice_for(card, date)`. Testes substituem `app.today()` no banco local; não há gancho de teste em produção.
6. Trigger em `accounts`: `opening_date` ≤ hoje e nunca posterior a um `paid_on` que use a conta (`DATA_ANTES_DO_SALDO_INICIAL`).
7. Views com `security_invoker = true`. Funções com `set search_path = ''` e nomes qualificados.

## 5. RPCs (todas `SECURITY INVOKER`)

**Erros:** `raise exception` com `message` = código estável; o cliente traduz. Gerais: `SEM_SESSAO`, `NAO_ENCONTRADO`, `DADOS_INVALIDOS` (campo em `detail`), `DATA_FUTURA`, `CATEGORIA_INVALIDA` (tipo errado ou arquivada em registro novo), `CONTA_INVALIDA`, `DATA_ANTES_DO_SALDO_INICIAL`.

**Idempotência na criação:** `insert ... on conflict (id) do nothing`. Se já existe com o mesmo conteúdo, devolve a linha; se difere, `JA_REGISTRADO` (a tela recarrega o registro).

**Edição:** recebe `p_updated_at`; se mudou, `DESATUALIZADO`, para uma aba velha não reverter um pagamento. Nulo = criação.

| RPC | Comportamento |
|---|---|
| `init_user()` | Sem nenhuma categoria, cria as 12 de despesa e as 6 de receita do pedido, `on conflict do nothing`. Não cria conta: a primeira tela pede nome e saldo reais |
| `save_transaction(p_id, p_kind, p_description, p_amount, p_account_id, p_to_account_id, p_category_id, p_payment_method, p_event_date, p_due_date, p_status, p_paid_on, p_paid_amount, p_notes, p_updated_at)` | Cria ou edita income/expense/transfer, inclusive pagos: grava a linha inteira, e os checks garantem coerência. `paid` sem dados: `paid_on = event_date`, `paid_amount = amount`. Despesa pendente sem vencimento: `due_date = event_date`. `paid_on` ≤ hoje. Não altera `kind` nem vínculo de recorrência. Recusa `card_payment` |
| `pay_transaction(p_id, p_paid_on, p_account_id, p_amount)` | `for update`. Pendente → pago; serve para receber. Já pago com os mesmos dados: devolve sem alterar; com outros: `JA_PAGO`. Cancelado: `CANCELADO` |
| `undo_payment(p_id)` | income/expense pago → pendente; zera `paid_*`; o previsto volta. Já pendente: sem efeito |
| `set_cancelled(p_id, p_cancelled)` | Pendente ↔ cancelado. Pago: `JA_PAGO` |
| `delete_transaction(p_id)` | Qualquer tipo. Em `card_payment` equivale a desfazer o pagamento. Inexistente: `false`, sem erro |
| `save_recurring(p_id, p_kind, p_description, p_amount, p_category_id, p_account_id, p_card_id, p_payment_method, p_frequency, p_start_date, p_end_date, p_count, p_notes)` | Só cria. `p_count` calcula o fim (ex.: financiamento em 48x). `start_date` ≥ hoje − 366 dias. Gera em seguida |
| `generate_recurring()` | Ao abrir o app. Trava cada regra; data = `start_date + next_n × intervalo`, sempre a partir da âncora, até o fim do 12º mês à frente ou `end_date`; insere e incrementa `next_n`. Conta → transação pendente com `due_date` = ocorrência. **Cartão → compra 1x na fatura, nunca conta a pagar** (I2) |
| `update_recurring(p_id, p_from, p_description, p_amount, p_category_id, p_account_id, p_payment_method, p_notes)` | "Esta e as próximas": altera a regra e as pendentes com `occurrence_date` ≥ `p_from`; no cartão, compras com data > hoje. Nunca toca pagas. Mudar dia, frequência ou destino = encerrar e criar outra |
| `end_recurring(p_id, p_from)` | `end_date = p_from − 1`; exclui pendentes ≥ `p_from` e compras futuras no cartão |
| `save_card(p_id, p_name, p_limit, p_closing_day, p_due_day, p_archived, p_updated_at)` | Ao mudar dias, recalcula só faturas **posteriores à aberta**. Parcelas não trocam de fatura; compras com data futura são realocadas |
| `delete_card(p_id)` | Só sem compras e pagamentos; senão `EM_USO` (arquivar) |
| `set_invoice_dates(p_invoice_id, p_closing, p_due)` | Fechamento estritamente entre os das vizinhas; não move compras |
| `save_purchase(p_id, p_card_id, p_kind, p_description, p_category_id, p_purchase_date, p_total, p_installments, p_first_installment, p_first_ref_month, p_notes, p_updated_at)` | Cria ou edita purchase/opening; na edição recria as parcelas na mesma transação. Data ≤ hoje. `p_first_ref_month` força a fatura da primeira parcela lançada. Total menor que os estornos: `ESTORNO_EXCEDE` |
| `refund_purchase(p_id, p_purchase_id, p_amount, p_date, p_ref_month)` | Crédito único, total ou parcial, na fatura da data ou na escolhida. Trava a compra; soma dos estornos ≤ total. As parcelas originais continuam |
| `delete_purchase(p_id)` | Com estorno vinculado: `TEM_ESTORNO` |
| `pay_card(p_id, p_card_id, p_account_id, p_amount, p_paid_on)` | Trava o cartão. Valor ≤ Σ em aberto positivo, senão `VALOR_ACIMA_DA_DIVIDA`. Cria `card_payment` pago |
| `get_dashboard(p_month)`, `get_report(p_from, p_to)` | JSON com todos os números da seção 6, já somados. `get_report` serve Relatórios, Planejamento e previsão dos próximos meses |

**Parcelas.** n = `installments_total − first_installment + 1`; base = `trunc(total/n, 2)`; a primeira lançada recebe `total − base×(n−1)`; exige total ≥ n × 0,01. Parcela k: competência = `purchase_date + (k−1) meses`; fatura = fatura da compra + (k−1).
**Em andamento (4 de 10):** informar a data original e `first_installment = 4`; a tela calcula o total como valor da parcela × restantes.
**Dívida anterior sem detalhe:** `opening` entra em fatura, limite e patrimônio, mas não em despesas. "Fatura sem detalhe" (I10) é uma purchase comum; avisar se a fatura já tiver compras.

**Fatura da compra (`app.invoice_for`).** Menor `closing_date` **> data**, usando as datas gravadas e, na falta, as calculadas: fechamento = `closing_day` limitado ao último dia do mês; vencimento no mesmo mês se `due_day > closing_day`, senão no seguinte. Testar também a fatura do mês anterior, se existir, pois a data pode ter sido editada. Criar com `on conflict do nothing`.

## 6. Regras e fórmulas

`hoje = app.today()`; M = mês [m0, m1].

### 6.1 `v_entries`: única fonte de receitas e despesas
União de `transactions` e parcelas de cartão, com: `id`, `source`, `kind` (income, expense, transfer, card_payment, card_purchase, card_refund, card_opening), `date` (competência), `description`, categoria, `account_id`, `to_account_id`, `card_id`, `amount` positivo, `status`, `installment_label` ("2/10"), `purchase_id`, `created_at` e:
- `income_amount` = `effective_amount` de income não cancelada; senão 0.
- `expense_amount` = `effective_amount` de expense não cancelada; parcela com sinal em purchase/refund; senão 0 (transferência, pagamento e opening).

Histórico, painel, relatórios e CSV usam esta view; assim batem entre si.

### 6.2 Contas
- `saldo(conta, D)` = se `opening_date ≤ D`: `opening_balance` + Σ`paid_amount` com `paid_on ≤ D` (+ income, − expense, − card_payment, − transfer na origem, + transfer no destino); senão 0.
- Conta arquivada sai dos seletores, mas **continua nas somas** e aparece enquanto o saldo ≠ 0.

### 6.3 Cartão
Faturas ordenadas por `ref_month`: Tᵢ = Σ parcelas da fatura; Cᵢ = Σ T até i; P = Σ `card_payment` do cartão.
- **Em aberto:** `Oᵢ = max(Cᵢ − P, 0) − max(Cᵢ₋₁ − P, 0)`; usar `Oᵢ⁺ = max(Oᵢ, 0)` em listas e somas. Parcial, sobra e crédito de estorno passam sozinhos à fatura seguinte [T].
- **Dívida(D)** = Σ parcelas de compras com `purchase_date ≤ D` − Σ pagamentos até D.
- **Limite disponível** = `limite − max(0, Dívida(hoje))`. Inclui parcelas futuras; exclui assinaturas ainda não cobradas. Pode ser negativo, com aviso.

**Estado (derivado):** antes do fechamento → **aberta** (ou **futura**, se posterior à aberta). A partir dele: `O ≤ 0` → **paga**; `O > 0` e vencimento < hoje → **atrasada**; `0 < O < T` → **parcial**; senão **fechada**. Mostrar sempre "pago X de T".
Juros, multa e anuidade: compra nova, categoria "Cartão de crédito". Pagamento não aceita categoria (I9).

### 6.4 Painel

| Indicador | Fórmula |
|---|---|
| Saldo total disponível | Σ saldo(contas `is_available`, min(hoje, m1)); em mês passado, "saldo no fim do mês" |
| Saldo previsto | Só M ≥ atual: disponível hoje + income pendentes − expense pendentes (contas `is_available`, competência ≤ m1, **inclusive vencidas**) − ΣO⁺ de faturas com vencimento ≤ m1 |
| Receitas | Σ`income_amount` em M; abaixo: recebidas / a receber |
| Despesas | Σ`expense_amount` em M; abaixo: pagas / pendentes / cartão |
| Saldo restante do mês | Receitas − Despesas. Legenda: "resultado do mês, não é dinheiro em conta" |
| Contas a pagar | expense pendentes com competência em M + O⁺ das faturas que vencem em M |
| Contas pagas | `paid_amount` de expense com `due_date` e `paid_on` em M + card_payment em M |
| Atrasadas | **Ignora o filtro**: pendentes com vencimento < hoje + faturas atrasadas |
| Próximas contas | Ignora o filtro: vencimento em [hoje, hoje+30], até 7, faturas incluídas |
| Últimas movimentações | 8 de `v_entries`, não canceladas, em M e ≤ hoje |
| Gráficos | Receitas × despesas dos 6 meses até M; categorias de M, 6 maiores + "Outras" |

**Competência:** conta = vencimento, mesmo paga em outro mês (I4); sem vencimento = data da compra; cartão = mês de cada parcela. Vale o valor efetivamente pago.

### 6.5 Planejamento e relatórios
- **Economia** = receitas − despesas; taxa = economia ÷ receitas ("—" se receita 0).
- **Limite:** usado = Despesas de M; aviso em 80% e 100%.
- **Meta:** % = `min(100, atual/alvo×100)`; restante = `max(0, alvo − atual)`.
- **Patrimônio financeiro(D)** = Σ saldo(todas as contas, D) − Σ Dívida(cartões, D). Série por fim de mês (atual: hoje), desde a menor `opening_date`. Informar que a compra parcelada pesa inteira aqui e mês a mês nas despesas (I6).
- **Evolução do saldo:** Σ saldo de todas as contas em cada fim de mês até hoje.
- **Comparativo:** diferença em R$ e %; "—" se a base for 0.
- **Maiores despesas:** 10 maiores `expense_amount` por lançamento ou parcela.
- **Categorias:** a tabela mostra todas, inclusive negativas por estorno; o gráfico, só positivas.

## 7. Telas e fluxos

Desktop: menu lateral. Celular: barra inferior **Painel · Movimentações · + · Contas · Mais**; formulários em painel de tela cheia, tabelas viram listas, alvos ≥ 44 px, sem rolagem horizontal a 320 px.

| Rota | Conteúdo |
|---|---|
| `#/painel` | 6.4; seletor até +12 meses |
| `#/movimentacoes` | `v_entries` com busca e filtros; 50 por página, ordem `date desc, id`; editar e excluir abrem a origem (parcela → compra) |
| `#/contas` | Atrasadas, mês, canceladas, recorrências e previsão de 6 meses |
| `#/cartoes` | Limite, faturas, compras, parcelas futuras, pagar, estornar, editar datas |
| `#/planejamento` | Limite, metas, economia, patrimônio, comparativo |
| `#/relatorios` | Mensal/anual e CSV |
| `#/ajustes` | Contas, transferência, categorias, senha, exportação JSON, sair |

- **Lançar (+, tecla N):** foco no valor; categoria, descrição, data = hoje, conta e forma = últimas usadas (preferência em localStorage, não dado). "Crédito" troca conta por cartão e mostra parcelas e a fatura prevista. Data futura → pendente. "Repetir" cria recorrência.
- **Pagar:** folha preenchida com data, conta e valor; depois, aviso com "Desfazer".
- **Editar recorrente:** "só esta" ou "esta e as próximas".
- **Excluir categoria/conta em uso:** o banco recusa (23503) e a tela oferece arquivar.
- **Falha de rede:** o formulário fica aberto, com o mesmo `id`; "Tentar de novo" não duplica. Sessão expirada: login em diálogo, sem perder o formulário.
- **Primeiro uso:** criar conta com saldo e data iniciais → painel vazio com próxima ação.
- **CSV:** `;`, vírgula decimal, BOM; texto iniciado por `= + - @`, tab ou CR recebe `'`; números negativos intactos. Exportações paginam até o fim, em blocos ≤ 1000 com ordem estável.

## 8. Segurança

- CSP em meta, primeira linha após o charset: `default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; font-src 'self'; connect-src https://REF.supabase.co; base-uri 'none'; form-action 'none'`. Logo: sem `style=` no HTML, sem script inline; estilos dinâmicos via CSSOM.
- `frame-ancestors` não funciona em meta: se `top !== self`, não renderizar.
- Texto do usuário só por `textContent`; `innerHTML` proibido com dados.
- Valores vão como texto decimal ("8.50"); o navegador não soma dinheiro. Datas montadas por partes, nunca `new Date('aaaa-mm-dd')`.
- Painel do Supabase: desativar novos cadastros, criar o usuário à mão, senha mínima 10, Site URL e redirect só para `login.html`.
- README: nunca usar `sb_secret_`/`service_role`; pausa do plano free; não versionar backups; `github.io` compartilha origem entre repositórios da mesma conta (domínio próprio isola).
- **Riscos aceitos:** token em localStorage (mitigado por CSP e `textContent`); sem cabeçalho contra clickjacking.

## 9. Testes de aceite

**Hoje = 22/12/2026.** Principal: R$ 1.000,00 em 01/12. Reserva: R$ 500,00 em 01/12, não disponível. Cartão: limite 5.000, fecha 10, vence 17.

**Cenário A (acumulado):** (1) Guaraná 8,50, 22/12, pago. (2) Salário 5.000, 05/12, recebido. (3) Aluguel 1.200, vence 05/12, pago por 1.210 em 05/12. (4) Transferência de 300 para Reserva. (5) Cartão, 300 em 3x, 09/12. (6) Cartão, 90 em 1x, 10/12. (7) Internet 100, vence 28/12, pendente. (8) Energia 150, vence 20/11, pendente. (9) Freelance 400, 30/12, pendente.

| Dezembro | Após A | B: pagar 100 do cartão em 22/12 | C: depois de B, estorno de 90 em 22/12 |
|---|---|---|---|
| Disponível | 4.481,50 | 4.381,50 | 4.381,50 |
| Receitas | 5.400,00 | = | = |
| Despesas | 1.508,50 (1.218,50 pagas; 100 pendentes; 190 cartão) | **1.508,50** | 1.418,50 |
| Restante | 3.891,50 | = | 3.981,50 |
| A pagar | 200,00 | 100,00 | 100,00 |
| Pagas | 1.210,00 | 1.310,00 | 1.310,00 |
| Atrasadas | 250,00 | 150,00 | 150,00 |
| Previsto | 4.531,50 | 4.531,50 | 4.531,50 |
| Limite disponível | 4.610,00 | 4.710,00 | 4.800,00 |
| Patrimônio | 4.891,50 | 4.891,50 | 4.981,50 |

Compra 5: faturas que vencem em 17/12, 17/01 e 17/02. Compra 6: 17/01. Novembro: despesas 150,00.

**Isolados**
1. 100 em 3x → 33,34 / 33,33 / 33,33. 0,02 em 3x → erro.
2. Faturas 500 (17/12) e 400 (17/01), pagar 200 → em aberto 300 (atrasada) e 400. Pagar mais 700 → 0 e 0. Excluir o pagamento de 200 → 0 e 200. Com tudo em aberto (900), pagar 900,01 → erro.
3. Compra de 15/09/2026, parcela 4 de 10, 50 cada → 7 parcelas, total 350; competências 15/12/2026 a 15/06/2027; a primeira vence em 17/01/2027.
4. `opening` de 250 → despesas +0; limite −250; patrimônio −250.
5. Assinatura mensal de 39,90 no cartão desde 15/12/2026 → limite cai só 39,90; janeiro prevê 39,90 de despesa; nenhuma conta a pagar avulsa.
6. Mensal desde 31/01/2027 → 31/01, 28/02, 31/03…, 12 ocorrências até 31/12/2027. Gerar de novo → 0 novas. Excluir uma, ou mudar seu vencimento, e gerar → não volta.
7. Anual em 29/02/2028 → 28/02/2029 … 29/02/2032 (datas do cálculo [T]).
8. Aluguel de A: `undo_payment` → pendente, 1.200; disponível +1.210.
9. `pay_transaction` em duas conexões simultâneas → um pagamento. Mesma criação duas vezes → uma linha; mesmo `id` com outro valor → `JA_REGISTRADO`.
10. Conta de janeiro paga em fevereiro → despesa em janeiro, saldo cai em fevereiro.
11. 1.200 despesas de 0,01 → total 12,00; CSV com 1.200 linhas.
12. Mudar fechamento de 10 para 5 → faturas até a aberta conservam as datas.
13. **REST direto** (PATCH, POST, DELETE) nas seis tabelas guardadas → `ESCRITA_DIRETA`; PATCH em `categories.kind` ou `user_id` → 42501.
14. **Isolamento:** `anon` negado em cada tabela, view e RPC; usuário B lê 0 linhas de A, não referencia conta/categoria/cartão de A e não altera nada via RPC com `id` de A; `signUp` falha.
15. Descrição `<img src=x onerror=alert(1)>` aparece como texto; no CSV, `=1+1` sai neutralizado.
16. Excluir o usuário no Auth remove todos os seus dados sem erro.

## 10. Alterações após a auditoria

- `save_recurring` ganhou `p_first_paid`: "já paguei" vale para a primeira ocorrência, na mesma transação.
- `pay_card` ganhou `p_expected_open`: recusa (`DESATUALIZADO`) se o saldo em aberto mudou desde que a tela o leu.
- `save_card` só mexe em faturas quando os dias mudam, congela a última fechada e a aberta, e descarta faturas vazias de cartão sem compras.
- `v_entries` ganhou `search_text` (`app.fold`): busca sem acentos.
- `preview_invoice` é uma consulta que mostra em qual fatura a compra cairá.
- Contas, categorias e metas conferem `updated_at` antes de alterar.
- A rota `#/movimentacoes` aparece no menu como **Histórico**.
