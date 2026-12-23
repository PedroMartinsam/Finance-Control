# 01 — Pesquisa de produto e mercado

**Como ler:** **[F#]** = veio de fonte consultada (lista no fim). **[O]** = opinião/recomendação do pesquisador, sem fonte. Sem marca própria, vale a do título.

## 1. O que os apps fazem

| Tema | Achado | Implicação para o projeto [O] |
|---|---|---|
| Tipos de movimento | O Firefly III tem três tipos: saída, entrada e transferência; esta última só entre contas próprias [F1] | Transferência é um tipo próprio, nunca "despesa + receita" |
| Cartão | O Firefly III orienta cadastrar o cartão como conta de ativo, não como passivo [F2] | Pagar fatura passa a ser movimento entre contas próprias |
| Pagamento de fatura | O Rocket Money o separa em categoria própria: as compras já foram contadas, e somar o pagamento duplicaria o gasto [F3] | Regra central da seção 3 |
| Cartão sem compras registradas | Nesse caso, o Rocket Money manda tratar o pagamento como gasto comum [F3] | Quem não lança as compras precisa de uma saída (seção 3, item 7) |
| Agendados | No YNAB, um agendamento futuro não altera o plano até a data; edita-se uma ocorrência ou todas as futuras [F4] | Pendente não mexe no saldo real |
| Recorrência | O Actual Budget permite pular uma ocorrência e lançar com a data de hoje sem deslocar a próxima [F5] | A próxima data vem da regra, não do dia do pagamento |
| Lançamento | No Organizze, um "+" único leva a despesa, receita ou transferência; pede valor e categoria, com opção de repetir por mês [F6] | Mesmo padrão aqui |
| Limites | O Organizze aceita teto de gasto por categoria [F6] | Limite mensal com barra de progresso |

## 2. Funcionalidades [O]

**Essencial**
- Lançamento rápido de receita e despesa: é o uso diário.
- Contas com saldo inicial e transferências: sem isso o saldo não bate com o banco.
- Categorias CRUD, com **arquivar** em vez de excluir quando houver uso: preserva o histórico.
- Contas a pagar com recorrência e status.
- Cartões, faturas e parcelas sem dupla contagem.
- Histórico com filtros.
- Dashboard mensal e relatório mensal/anual com CSV.

**Útil (depois do núcleo)**
- Limite por categoria, metas e comparativo com o mês anterior.
- Patrimônio: saldo das contas + ativos informados à mão − dívida dos cartões.
- Saldo previsto para o fim do mês.
- Ajuste de saldo explícito; duplicar lançamento; desfazer.

**Descartar**
- Open Finance e leitura de notificações: exigem backend, custo e segurança fora da stack. Usuários também relatam falhas na captura automática [F7] e problemas de sincronização [F8].
- Orçamento por envelopes completo: método elogiado, mas há quem ache complexa a lógica de cartão do YNAB [F7]. Limites simples bastam.
- Multiusuário, multimoeda, tags, anexos, cotação de investimentos, gamificação e IA: fora do pedido.

## 3. Cartão de crédito: decisões

**Fatos.** A compra feita antes do fechamento entra na fatura atual; depois dele, na seguinte. No próprio dia o destino é incerto, pois o banco pode fechar a qualquer hora. O vencimento costuma vir de 7 a 10 dias após o fechamento, variando por cartão [F9].

**Recomendações [O]**

1. **Duas visões, com rótulo claro:**
   - *Gasto (competência):* compras no cartão contam como despesa. Alimenta "Despesas do mês", categorias, limites e relatórios.
   - *Caixa:* só o que entra ou sai das contas. Alimenta "Saldo".
2. **Pagar fatura = transferência** conta → cartão. Reduz o saldo da conta e a dívida; **não** entra em despesas, categorias nem relatórios de gasto.
3. **Parcelas:** gerar todas na compra. A parcela 1 fica no mês da compra e as demais nos meses seguintes; a fatura de cada uma avança um mês. Centavos restantes vão para a primeira (R$ 100 em 3x = 33,34 + 33,33 + 33,33).
4. **Limite disponível** = limite − todas as parcelas ainda não pagas, inclusive as futuras.
5. **Fatura sugerida e editável:** compra no dia do fechamento vai, por padrão, para a próxima. Guardar fechamento e vencimento **em cada fatura**, para que mudar o cartão não altere as antigas.
6. **Estados da fatura:** aberta, fechada, parcialmente paga, paga, atrasada. Aceitar pagamento parcial. Juros, multa e anuidade são despesas novas; estorno é crédito na fatura.
7. **Dívida anterior ao uso do sistema** entra como saldo inicial do cartão. Sem detalhar compras, lançar uma única despesa "fatura sem detalhe" **no cartão**; o pagamento continua sendo transferência.
8. **"Contas a pagar"** mostra a fatura como um item só, nunca as compras dela.

**Teste de aceite:** compra de R$ 300 no cartão → despesas +300, saldo igual. Pagamento da fatura → despesas iguais, saldo −300, dívida zero.

## 4. Recorrência: decisões

**Fatos.** Os apps divergem no dia 31: no Actual, os meses sem essa data são pulados, e há a opção "último dia" [F5]; o YNAB usa o último dia dos meses curtos [F4]. O Actual pode mover datas de fim de semana, mas não considera feriados [F5].

**Recomendações [O]**
- Separar **regra** de **ocorrência**.
- Dia 29, 30 ou 31: usar o último dia do mês curto e **voltar ao dia original** depois (31/01 → 28/02 → 31/03).
- Gerar ocorrências para cerca de 12 meses, completando ao abrir o app. A geração deve ser idempotente: uma ocorrência por regra e data.
- Editar pergunta: "só esta" ou "esta e as próximas". **Nunca alterar ocorrências pagas.**
- **"Atrasado" é calculado** (pendente + vencimento anterior a hoje, fuso de São Paulo), não gravado. Gravados: pendente, pago, cancelado.
- Pagar pede data, conta e valor efetivo, já preenchidos.
- Cancelada mantém histórico e sai dos totais.
- Não ajustar fim de semana na v1; o dono edita a data.

## 5. Dashboard [O]

1. Seletor de mês no topo, valendo para a tela toda.
2. Cartões: **saldo atual** (contas, sem cartão), **receitas**, **despesas**, **a pagar**, **pagas**. Saldo previsto como linha secundária.
3. Alerta apenas se houver conta atrasada, com ação "Pagar".
4. Próximas contas (5 a 7, incluindo faturas), com pagamento em um toque.
5. Últimas movimentações (5 a 8).
6. Dois gráficos:
   - **Receitas x despesas, últimos 6 meses**: barras agrupadas.
   - **Despesas por categoria no mês**: barras horizontais ordenadas, top 6 + "Outras".

**Definições fixas:** despesas do mês = todas as não canceladas, pagas ou pendentes, pela data de competência, inclusive cartão. Saldo atual = saldo inicial + entradas recebidas − saídas pagas ± transferências. Previsto = atual + a receber − contas pendentes − faturas em aberto com vencimento até o fim do mês. "A pagar" e "Pagas" coincidem em parte com "Despesas": **não somar os cartões entre si**. Em mês passado, mostrar o saldo de fechamento.

## 6. Padrões de UX [O]

- **"+" sempre visível** e atalho de teclado. Foco inicial no valor, teclado decimal no celular.
- **Obrigatórios: valor, categoria.** Descrição opcional. Data = hoje, status = pago, conta e forma de pagamento = últimas usadas. O resto fica em "Mais opções".
- Meta mensurável: despesa simples em **até 10 segundos e 5 toques**.
- Categorias mais usadas como botões.
- Escolher "crédito" troca o campo conta por cartão e revela parcelas e fatura.
- Valor em formato BRL, aceitando "12,50" e "1.234,56"; datas dd/mm/aaaa.
- Tema escuro: contraste AA; verde/vermelho sempre com sinal, ícone ou texto.
- Categorias padrão prontas; telas vazias indicam a próxima ação.
- CSV com separador `;`, vírgula decimal e UTF-8 com BOM, para o Excel pt-BR. Neutralizar textos iniciados por `=`, `+`, `-` ou `@`.

## 7. Problemas comuns

| Problema | Origem | Prevenção [O] |
|---|---|---|
| Saldo divergente | Títulos de reclamações contra o Mobills [F8] | Cálculo sempre a partir dos lançamentos; ajuste explícito |
| Registro manual vira obrigação; notificações culpam o usuário | Relatos isolados [F10] | Formulário curto, tom neutro |
| Fatura contada duas vezes | Risco tratado em [F3] | Seção 3 |
| Mês errado por fuso ou arredondamento | [O] | Data sem hora; dinheiro em decimal exato |

## 8. Decisões que o dono pode querer rever [O]

1. Despesa de cartão conta no mês da compra (recomendado), não no do pagamento.
2. Compra no dia do fechamento vai para a próxima fatura.
3. Parcelas distribuídas mês a mês, não o total no mês da compra.

## 9. Fontes e limites

- [F1] Firefly III, transações: https://docs.firefly-iii.org/how-to/firefly-iii/finances/transactions/
- [F2] Firefly III, contas: https://docs.firefly-iii.org/how-to/firefly-iii/finances/accounts/
- [F3] Rocket Money, pagamento de cartão: https://help.rocketmoney.com/en/articles/3584527-working-with-credit-card-payments-transfers
- [F4] YNAB, agendamentos: https://support.ynab.com/en_us/scheduled-transactions-a-guide-BygrAIFA9.md
- [F5] Actual Budget, agendamentos: https://actualbudget.org/docs/schedules
- [F6] Canaltech, como usar o Organizze: https://canaltech.com.br/apps/como-usar-organizze/
- [F7] Tecnoblog Comunidade (opiniões de usuários): https://tecnoblog.net/comunidade/t/melhor-app-de-gestao-financeira/46180
- [F8] Reclame Aqui, Mobills — **só os títulos nos resultados de busca; textos não lidos**: https://www.reclameaqui.com.br/mobills-educacao-financeira/divergencia-de-saldo-no-aplicativo-mobills-e-falhas-no-suporte_8ec0Z9Jb38txg9Me/ e https://www.reclameaqui.com.br/mobills-educacao-financeira/problemas-de-sincronizacao-e-funcionalidades-apos-ativacao-do-open-finance-na-conta-premium-mobills_ZUZD-DDnkifO6ofj/
- [F9] Mobills, melhor dia de compra: https://www.mobills.com.br/blog/cartao-de-credito/melhor-dia-de-compra-cartao-de-credito/
- [F10] Product Hunt, por que usuários largaram apps: https://www.producthunt.com/p/general/what-s-the-money-app-you-rage-quit-and-what-finally-did-it

**Limites:** as páginas foram lidas por resumo automático, não na íntegra, e nenhum app foi testado. Não foi confirmado como Mobills, Organizze e Monarch tratam competência x caixa e pagamento de fatura. Não foi encontrada fonte sólida sobre UX de dashboards financeiros: as seções 5 e 6 são opinião. Os relatos de usuários são poucos.
