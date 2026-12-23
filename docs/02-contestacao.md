# 02: Contestação do Agente 1 (Agente 2)

Base: `01-pesquisa-produto.md`, a pesquisa `02a` e o pedido original do dono. Reabri 4 das 10 fontes do Agente 1 (F2, F3, F5, F9). As regras propostas são opinião técnica minha, salvo indicação.

**Veredito:** o núcleo (cartão, transferência, recorrência) é bom e deve ficar. Mas o documento rebaixa itens obrigatórios, tem duas contradições internas, deixa casos que quebram os números e quase não trata de segurança.

## 1. MANTER / ALTERAR / DESCARTAR

| Item | Decisão | Justificativa |
|---|---|---|
| Pagar fatura = transferência | **MANTER** | Cheguei à mesma regra sozinho; F3 sustenta o motivo |
| Competência x caixa com rótulos | **MANTER** | Sem isso, "gastei" e "tenho" se confundem |
| Resíduo na 1ª parcela; limite desconta parcelas futuras | **MANTER** | A soma fecha e o limite não fica inflado |
| "Atrasado" calculado; dia-âncora 31 → 28 → 31 | **MANTER** | Status gravado envelhece; pular meses, como o Actual, omitiria contas reais |
| Compra no dia do fechamento → próxima, editável | **MANTER** | F9 diz que o dia é incerto; o Nubank adota a próxima. Como varia, a edição é indispensável |
| Metas, limite, patrimônio e comparativos como "úteis, depois do núcleo" | **ALTERAR** | São obrigatórios (5.7 do pedido). Podem vir por último, não ficar de fora |
| Limite só por categoria | **ALTERAR** | O pedido é limite mensal **geral**. Por categoria é complemento |
| Cartões do dashboard | **ALTERAR** | Falta **"Saldo restante do mês"**, exigido. Definir: receitas − despesas do mês |
| Descrição opcional | **ALTERAR** | O histórico busca por descrição. Se vazia, preencher com o nome da categoria |
| Status padrão "pago" | **ALTERAR** | Só quando a data não é futura; com vencimento futuro, "pendente" |
| Ocorrência única por regra e data | **ALTERAR** | Insuficiente: ver I1 |
| Estados da fatura | **ALTERAR** | Derivar de datas e pagamentos, não gravar |
| Pagamento "em um toque" | **DESCARTAR** | Contradiz a seção 4, que pede data, conta e valor. O toque abre confirmação preenchida |
| Duplicar lançamento e "desfazer" genérico | **DESCARTAR na v1** | Fora do pedido. Desfazer **pagamento**, porém, é essencial |
| Open Finance, envelopes, multimoeda, anexos, IA | **DESCARTAR** (concordo) | Custo alto e nenhum pedido do dono |

## 2. Inconsistências financeiras

**I1. Ocorrência ressuscitada (alto).** Se o usuário excluir uma ocorrência, a geração ao abrir o app a recria. Se mudar a data, a chave regra + data não reconhece a original e gera duplicata. Correção: guardar `data_prevista` (imutável, na chave única) separada do `vencimento` (editável), e cancelar em vez de excluir.

**I2. Assinatura recorrente no cartão (alto).** Não prevista. Tratada como conta a pagar, aparece ali e também dentro da fatura, e o saldo previsto a desconta duas vezes. Correção: recorrência com destino cartão gera **compra na fatura**, nunca conta a pagar.

**I3. Atrasadas de meses anteriores (alto).** O seletor "vale para a tela toda", logo uma conta vencida em novembro some em dezembro. Correção: o alerta de atraso ignora o filtro, e o previsto inclui todas as pendentes vencidas.

**I4. Competência das contas indefinida (alto).** Conta de janeiro paga em fevereiro pertence a qual mês? Proposta: despesa pelo vencimento, caixa pela data do pagamento, em dois campos. Se o valor pago diferir do previsto, vale o efetivo.

**I5. "Despesas do mês" mistura pagas e pendentes (médio).** O total está certo como competência, mas parece dinheiro já gasto. Mostrar "pagas X, pendentes Y" abaixo.

**I6. Patrimônio x parcelas (médio).** Uma compra de R$ 300 em 3x gera despesa de R$ 100 no mês, mas dívida de R$ 300 imediata. Patrimônio e resultado mensal não vão bater. É aceitável, se documentado na tela e coberto por teste.

**I7. Metas contadas em dobro (médio).** Dinheiro guardado continua em alguma conta. Meta é marcação de progresso: não soma ao patrimônio nem conta como despesa.

**I8. Compra lançada em fatura já paga (médio).** O estado precisa voltar para parcial, com aviso. Excluir compra com parcela em fatura paga deve ser bloqueado; usar estorno na fatura aberta.

**I9. Categoria "Cartão de crédito" (médio).** O dono a pediu, mas ela convida a lançar a fatura como gasto. Mantê-la para anuidade e juros, com essa explicação, e impedir seu uso no pagamento da fatura.

**I10. "Fatura sem detalhe" (baixo).** Só é segura se a fatura não tiver compras. Avisar quando tiver.

**I11. Receita prevista (médio).** O previsto usa "a receber", mas nenhum status de receita foi definido. Usar pendente/recebida.

## 3. Funcionalidades esquecidas

- Relatórios: **evolução do saldo** e **maiores despesas**, ambas exigidas.
- **Evolução** do patrimônio: ativos informados à mão precisam de valor por data; só o valor atual não produz histórico.
- Compras parceladas **já em andamento** ao começar a usar (ex.: parcela 4 de 10).
- Desfazer pagamento de conta e de fatura.
- Recuperação de senha e sessão expirada durante o preenchimento.
- Exportação completa (JSON) como backup.
- Erro de conexão sem perder o formulário nem duplicar no reenvio.

## 4. Afirmações sem sustentação

- F9, F3 e a orientação de F2 conferem com o que li.
- **F5, parcial:** lançar hoje sem deslocar a próxima data confere. Que **pular** também não desloca não ficou claro na página.
- **F2:** a página não explica como registrar o pagamento da fatura; essa parte é inferência, corretamente marcada como opinião.
- "10 segundos e 5 toques" é meta arbitrária. Útil como teste, não como evidência.
- F8 (só títulos) e F10 (relatos isolados) não justificam decisões. O próprio autor reconhece.
- Não reabri F1, F4, F6, F7, F8 e F10.

## 5. Adequação ao uso pessoal

Conta + forma de pagamento lembradas atendem ao exemplo do Guaraná. Evitar excesso: gerar 12 meses basta, e cinco estados de fatura não exigem cinco telas. Dinheiro vivo pode ser uma conta "Carteira", opcional; saque é transferência.

## 6. Segurança: lacuna principal

O documento só cobre injeção em CSV. Bloqueiam a entrega (detalhes em `02a`):

1. RLS e grants explícitos em todas as tabelas; `anon` sem acesso.
2. Views com `security_invoker`.
3. FKs compostas com `user_id`.
4. Cadastro público desativado no painel.
5. Texto do usuário nunca via `innerHTML`; CSP restritiva.
6. Pagar, estornar, parcelar e gerar recorrência em RPC transacional e idempotente.
7. Totais somados no banco: o limite de 1.000 linhas e o `number` do JavaScript anulam o "decimal exato" se a soma ocorrer no navegador.

## 7. Para o Agente 3 decidir

1. I1 a I4 antes de fechar o esquema, pois mudam colunas e chaves.
2. Saldo de fatura parcial: sugiro mantê-lo na fatura original, com juros como despesa nova, para não duplicar a dívida.
3. Confirmar com o dono: gasto no cartão pelo mês da compra, com parcelas distribuídas.
