# 05 — Aprovação executiva (Agente 5)

22/12/2026. Não participei do desenvolvimento. Usei o produto no Chromium, em 1360 e 390 px, com a conta de demonstração e com contas novas. O ambiente é um simulador das APIs do Supabase sobre PostgreSQL real.

## Decisão: **APROVADO PARA ENTREGA**; uso com dados reais depende de E2

Decisão final, após a verificação no fim deste documento. O texto abaixo é o da 1ª avaliação, cuja decisão foi **APROVADO COM CONDIÇÕES**:

- **Para entregar:** corrigir E1, a orientação errada do saldo inicial.
- **Para confiar dados reais ao sistema:** concluir o `CHECKLIST.md` no seu projeto Supabase (E2).

## Justificativa

O produto cumpre a proposta. As contas fecharam em tudo que conferi, o lançamento diário é rápido e pagar a fatura não repete a despesa. Não encontrei erro crítico nem alto.

Duas coisas impedem a aprovação plena: a primeira tela induz ao saldo errado, e nada foi executado em um Supabase real.

## Avaliação por área

| Área | Parecer |
|---|---|
| Uso diário | **Bom.** Guaraná no celular: 6 toques no primeiro uso, trocando Pix por Dinheiro; 4 no seguinte, porque a forma foi lembrada. Não conto a digitação. Salvar fica sempre visível |
| Primeiro uso | **Precisa de ajuste.** Saldo inicial confuso (E1) |
| Cálculos | **Bom.** Refiz à mão o saldo da demonstração: R$ 15.079,60. Conta de 120 paga por 125: um registro só, e desfazer voltou ao valor original |
| Cartão | **Bom, com ressalva.** Compra de 300 em 3x: +100 no mês e −300 no limite. Pagar a fatura baixou o saldo e manteve as despesas. A janela de pagamento não diz qual fatura paga (E3) |
| Design | **Bom.** Sóbrio e consistente; sem rolagem horizontal a 390 e 320 px. Painel e Relatórios são longos no celular |
| Segurança | **Boa no que foi testado.** Acesso anônimo recusado; o segundo usuário não leu nem excluiu dados do primeiro |
| Arquitetura | **Adequada.** Dispensar `bills` e `profiles` simplifica e está justificado. A guarda de escrita é sofisticada para uso pessoal, mas protege os cálculos |

**O que faria o dono desistir:** a instalação (endereço repetido em três arquivos), que só acontece uma vez, e lançar tudo à mão, que é da natureza do pedido.

## Correções posteriores à 3ª auditoria

| Item | Minha verificação |
|---|---|
| A36 | **Confirmado.** Duas abas: a segunda avisou, não abriu o pagamento e nada foi pago em dobro |
| A37 | **Confirmado.** Somar 100 em duas abas: a segunda foi recusada, com a janela aberta antes ou depois |
| A38 | **Parcial.** O teste passa (159 de 159, em banco novo criado pelo `install.sql`). Não repeti a retirada da correção |
| A39 | **Confirmado.** Avisa "não existe mais" e tira o item da lista |
| A40 | **Confirmado** em "Pagar cartão": clique duplo abre uma janela |

## Critérios de aceitação (seção 12)

"Local" significa comprovado no simulador com PostgreSQL real.

| Critério | Situação | Evidência | Falta no Supabase real |
|---|---|---|---|
| Login e logout | Local | Entrei, saí; página interna volta ao login | Login real, e-mail de recuperação, cadastro desligado |
| Dados no Supabase | **Só no simulador** | Lançamentos continuam após F5 | **Persistência no projeto do dono** |
| Receitas | Local | Criei, editei e excluí | Repetir |
| Despesas | Local | Guaraná, com busca por "guarana" | Repetir |
| Contas futuras | Local | Criar, pagar, desfazer | Repetir |
| Recorrências | Local | Internet mensal: 13 vencimentos até 28/12/2027 | Repetir |
| Cartões e parcelas | Local | 3x, três faturas, pagamento | Comparar com a fatura do banco |
| Painel com dados reais | Local | Valores mudam a cada operação | Conferir com dados próprios |
| Filtros | Local | Testei a busca; os demais, pela auditoria | — |
| Relatórios corretos | Local | Mensal, anual e CSV coerentes com o painel | Abrir o CSV no Excel |
| Celular | Emulado | Todas as telas a 390 e 320 px | Aparelho físico e Safari |
| RLS validado | Local | RLS ativa nas 10 tabelas; isolamento por HTTP | Consulta do checklist e Security Advisor |
| Sem erros críticos ou altos (2 critérios) | Sim | Auditoria e meu uso | — |
| Agente 4 aprovou | Sim | 3ª rodada; não reviu A36–A40 | — |
| Agente 5 aprova | **Com condições** | Este documento | E2 |

## Exigências

### Bloqueantes

**E1. Saldo inicial: a tela pede uma coisa e o formulário, outra (antes da entrega).**
Reprodução: conta nova → o painel diz "Informe onde seu dinheiro está **hoje**" → Criar conta. O formulário vem com início em **01/12** e pede o "saldo no início desse dia". Digitei 1.000 como saldo de hoje e lancei um mercado de 200 do dia 10. O saldo caiu para 800, embora esse gasto já estivesse descontado.
Correção: começar com a data de hoje e o rótulo "Quanto há nesta conta hoje". Para lançar dias anteriores, explicar que é preciso recuar a data e informar o saldo daquele dia.

**E2. Validação no projeto real (cabe ao dono, antes do uso).**
Seguir o `CHECKLIST.md`, começando por Segurança. Se algum item falhar, esta aprovação fica suspensa.

### Não bloqueantes, por prioridade

**E3. Dizer qual fatura está sendo paga.** Compre 300 em 3x e pague a fatura de janeiro. A tela passa para a de fevereiro, "Futura", com o mesmo valor de R$ 100,00 e o botão Pagar. A janela só diz "Pagar Roxo". Registrei dois pagamentos seguidos sem aviso. Mostrar o vencimento na janela e, se a fatura for futura, avisar "você está adiantando".

**E4. "Pagas" com dois valores no mesmo painel.** Na demonstração, R$ 2.188,90 na barra e R$ 1.789,00 em "Pagas no mês". Ambos corretos, com critérios diferentes. Trocar o primeiro por "Já saiu da conta" e o segundo por "Contas e faturas pagas".

**E5. "mês anterior: +R$ 900,00 (+19%)" em Relatórios** parece o valor do mês anterior. Usar "em relação ao mês anterior".

**E6. Meta separada da reserva.** Na demonstração há R$ 3.800 na conta Reserva e R$ 2.000 na meta de mesmo propósito. Exige atualizar dois lugares; avaliar um vínculo no futuro.

**E7. Cópia sem restauração.** O README avisa; a tela de Ajustes deveria avisar também.

## Limites da aprovação

- Não testei Supabase, GitHub Pages, e-mail, Safari, Firefox, celular físico, leitor de tela nem Excel.
- Toques contados por automação; não medi o tempo de uma pessoa.
- Cálculos em massa, segurança aprofundada e acessibilidade se apoiam no Agente 4.
- E1 deve ser conferida em conta nova após a correção. Não exige nova auditoria completa se mudar apenas textos e a data padrão.

---

# Verificação das exigências

22/12/2026. Executei cada correção em contas novas, no mesmo ambiente local, e percorri as sete telas em 1360 e 390 px.

| Exigência | Situação | Evidência |
|---|---|---|
| E1 | **Resolvida** | A data padrão é hoje e o campo diz "Quanto há nesta conta agora". Com 1.000, o mercado de 200 do dia 10 foi recusado com explicação, e o saldo ficou em 1.000. Recuando para 01/12, o rótulo vira "Saldo no início do dia 01/12/2026"; com 1.200 e o mesmo mercado, o saldo dá 1.000. Resta E8 |
| E2 | **Pendente, com o dono** | Depende do projeto Supabase real |
| E3 | **Resolvida** | A janela mostra o vencimento e o valor em aberto. Na fatura de 17/02/2027, avisa que o pagamento está sendo adiantado |
| E4 | **Resolvida** | "Já saiu da conta" R$ 2.188,90; "Contas e faturas pagas" R$ 1.789,00 |
| E5 | **Resolvida** | "+R$ 900,00 (+19%) em relação ao mês anterior" |
| E6 | **Adiada** | Melhoria futura, aceita |
| E7 | **Resolvida** | Ajustes avisa que não há tela para restaurar a cópia |
| Regressão | **Nenhuma encontrada** | Sem rolagem horizontal, defeito visual ou erro de console nas sete telas |

## Achado novo, não bloqueante

**E8 (MÉDIO). Editar a conta no mesmo dia em que ela começa.** Crie a conta com 1.000 e lance 8,50: o saldo é 991,50. Em Ajustes → Editar, o campo "Quanto há nesta conta agora" mostra 1.000,00, que é o saldo inicial. Ao "corrigir" para 991,50, o saldo cai para 983,00. Só ocorre quando a data de início é hoje.
Correção: na edição, usar sempre o rótulo "Saldo no início do dia…" (`account-form.js`, função `paint`). Recomendo incluir antes da entrega; é uma mudança de texto.

## DECISÃO FINAL: **APROVADO PARA ENTREGA**

A exigência que bloqueava a entrega (E1) foi resolvida. E8 não bloqueia porque exige editar a conta no primeiro dia e pode ser desfeito corrigindo o valor.

**A condição E2 continua valendo:** só confie dados reais ao sistema depois de concluir o `CHECKLIST.md` no seu projeto Supabase. Se algum item falhar, a aprovação fica suspensa.

---

**Nota do desenvolvimento (CTO, não do Agente 5):** E8 corrigida depois desta decisão. Ao editar, o campo diz sempre "Saldo no início do dia…". Conferi em uma conta começada hoje.
