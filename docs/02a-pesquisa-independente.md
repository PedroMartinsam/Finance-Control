# 02a: Pesquisa independente de riscos (Agente 2)

Data: 22/12/2026. Feita sem ler `01-pesquisa-produto.md`.

**Legenda:** **[F]** = consta de página que abri. **[O]** = opinião ou conhecimento técnico meu, sem fonte aberta nesta etapa. As páginas foram lidas por ferramenta de resumo: confirmar o texto original antes de citar literalmente.

## 1. Segurança

**S1. Grants e RLS são camadas separadas (crítico)**
- [F] O Postgres confere primeiro o grant e só depois a policy; sem grant, erro 42501. [1]
- [F] Mudança de 2026: tabelas novas em `public` deixam de ficar expostas à API automaticamente. Padrão em projetos novos desde 30/05/2026 e, pelo cronograma, em todos desde 30/10/2026. Tabelas antigas mantêm os grants. [2]
- [O] Tutoriais antigos vão falhar com 42501. O SQL deve trazer `revoke all ... from anon`, grants mínimos a `authenticated`, RLS e policies `to authenticated`. Nenhuma tabela precisa de `anon`.

**S2. Policies**
- [F] `auth.uid()` é nulo em requisição anônima; `(select auth.uid())` evita reavaliação por linha; UPDATE também depende de policy de SELECT. [1]
- [O] UPDATE precisa de `USING` e `WITH CHECK`, para impedir a troca de `user_id`.

**S3. FORCE RLS não é a defesa principal**
- [F] O dono da tabela normalmente ignora RLS; FORCE o submete. Superusuário e papéis BYPASSRLS ignoram sempre. [3]
- [O] O navegador usa `anon`/`authenticated`, que não são donos, então FORCE acrescenta pouco. Aceitável como reforço, mas testar o efeito sobre funções definer.

**S4. Views vazam por padrão (crítico)**
- [F] Views rodam com os direitos do criador; no Postgres 15+ usar `security_invoker = true`. [1]

**S5. Funções**
- [F] `security definer` exige `search_path = ''`, nomes qualificados e schema não exposto na API. [1]
- [O] Preferir `security invoker` nas RPCs. Funções recebem EXECUTE para PUBLIC por padrão: revogar e conceder só a `authenticated`.

**S6. Chave estrangeira para dado de outro usuário (alto)**
- [F] Verificações de FK e unicidade ignoram RLS, e a documentação alerta para vazamento indireto por esse canal. [3]
- [O] Uma despesa do usuário A poderia apontar para a conta de B. Solução: `unique (user_id, id)` e FK composta `(user_id, conta_id)`. Vale mesmo com um só usuário, pois o cadastro pode ser aberto por engano.

**S7. Chaves**
- [F] `sb_publishable_` substitui `anon` e pode ir ao navegador; `sb_secret_` ignora RLS e nunca pode. Fim das chaves antigas previsto para o início de 2027. [4]
- [O] Começar já com a publishable. Chave pública no repositório é esperada: quem protege é a RLS.

**S8. Cadastro público**
- [O] Esconder o botão não basta, pois o endpoint continua acessível com a chave pública. Desativar novos cadastros no painel, criar o usuário manualmente e testar que `signUp` falha.

**S9. XSS e token**
- [O] O supabase-js guarda a sessão em `localStorage`; um XSS a rouba. Usar `textContent`, nunca `innerHTML` com descrições, nomes ou dados importados.
- [O] No CSV, neutralizar células iniciadas por `=`, `+`, `-` ou `@` (injeção de fórmula), sem estragar valores negativos numéricos.
- [O] Em `usuario.github.io`, todos os repositórios dividem a mesma origem, logo o mesmo `localStorage`. Outro site do dono com XSS atinge este. Domínio próprio isola.

**S10. CSP e SRI**
- [F] CSP por meta deve ficar no início do `<head>`; não aceita `frame-ancestors`, `sandbox`, `report-uri` nem modo report-only. [5]
- [O] O Pages não permite cabeçalhos próprios, portanto não há proteção plena contra clickjacking. Política sugerida: `default-src 'none'`, `script-src 'self'`, `connect-src` só com a URL do projeto, sem `unsafe-inline`.
- [O] Hospedar o supabase-js no repositório, em versão fixa. Se usar CDN: versão exata, `integrity` e `crossorigin`.

**S11. Limite de linhas**
- [F] O padrão é 1.000 linhas por requisição, configurável; recomenda-se paginar. [6]
- [O] O corte é silencioso: um total anual somado no navegador sairia errado sem aviso. Somar no banco e paginar histórico e CSV com ordenação estável (`data, id`).

**S12. Pausa e backup**
- [F] Projeto free pausa com pouca atividade em 7 dias, com aviso por e-mail cerca de uma semana antes. A página atual dá até 1 ano para restaurar. [7]
- **Conflito:** um changelog antigo tem no título 90 dias [8, não aberto]. Seguir a página atual, sem depender do prazo.
- [O] Não contar com backup automático no free (confirmar no painel). Oferecer exportação completa em JSON; o CSV de relatório não restaura o sistema. Não versionar backup em repositório público.

## 2. Inconsistências financeiras

Itens [O], salvo indicação.

| # | Risco | Regra proposta |
|---|---|---|
| F1 | Arredondamento: R$ 100 em 3x não fecha | Centavos inteiros ou `numeric(14,2)`, nunca float. 33,34 + 33,33 + 33,33, com resíduo na primeira; o banco valida soma = total |
| F2 | Compra no dia do fechamento | [F] No Nubank, vai para a fatura seguinte; fechamento 7 dias corridos antes do vencimento, variável por emissor. [9] Padrão: `data >= fechamento` vai para a próxima, com ajuste manual da fatura |
| F3 | Mudar o dia de fechamento | Gravar as datas em cada fatura; a mudança vale só para as futuras |
| F4 | Recorrência nos dias 29 a 31 | Guardar o dia-âncora e calcular a partir da data original: 31/01, 28/02, 31/03. Somar mês a mês sobre a última data fixa o dia 28. O mesmo vale para 29/02 anual |
| F5 | Fuso horário | Usar `date` para datas financeiras. `new Date('2026-12-01')` é meia-noite UTC, ou seja, 30/11 em São Paulo. Montar a data por partes; no banco, `(now() at time zone 'America/Sao_Paulo')::date` |
| F6 | "Atrasado" gravado envelhece | Derivar: pendente com vencimento anterior a hoje. Gravar só pendente, pago e cancelado |
| F7 | Clique duplo ou duas abas | RPC transacional que só paga se pendente, chave de idempotência única e `unique (recorrencia_id, data_prevista)`. Desabilitar o botão não basta |
| F8 | Fatura contada duas vezes | Compra é despesa; pagar fatura é liquidação (sai da conta, reduz a dívida) e não entra em gastos |
| F9 | Transferência vista como gasto | Tipo próprio com origem e destino, fora de receitas e despesas. Aporte em meta: igual |
| F10 | Estorno | Lançamento ligado ao original, que reduz a despesa da categoria e não vira receita. Definir parcial, parcelado e pós-fechamento |
| F11 | Editar ou excluir item pago | Desfazer o pagamento antes de alterar valor, conta ou data. Em recorrência, perguntar: só esta ou as futuras; nunca reescrever pagas |
| F12 | Excluir conta, cartão ou categoria com histórico | `on delete restrict` e arquivamento; nunca cascade |
| F13 | Realizado x previsto | Realizado = saldo inicial + movimentos efetivados. Previsto = realizado + pendentes + faturas em aberto. Rotular ambos |
| F14 | Competência x caixa | Decidir o mês da compra no cartão. Sugiro: gastos por data da compra ou parcela, fluxo de caixa pelo vencimento; nunca misturar no mesmo total |
| F15 | Pagamento parcial de fatura | Guardar valor pago e saldo; juros são despesa nova |
| F16 | Limite do cartão | Parcelas futuras também consomem limite, não só a fatura atual |

## 3. Prioridades

**Bloqueiam a entrega:** S1, S4, S6, S8, S9, S11, F1, F2, F5, F7, F8, F9.

**Testes mínimos:** acesso anônimo negado em cada tabela, view e RPC; segundo usuário não lê nem referencia dados do primeiro; pagar duas vezes gera um só movimento; pagar fatura não altera o total de gastos; mais de 1.000 lançamentos somam certo; recorrência do dia 31 atravessa fevereiro; compra na véspera, no dia e após o fechamento.

**Decisões do dono:** competência ou caixa no dashboard; regra do dia de fechamento de cada cartão; aceitar a pausa do plano free.

## 4. Fontes

Abertas:
1. https://supabase.com/docs/guides/database/postgres/row-level-security.md
2. https://supabase.com/changelog/45329-breaking-change-tables-not-exposed-to-data-and-graphql-api-automatically.md
3. https://www.postgresql.org/docs/current/ddl-rowsecurity.html
4. https://supabase.com/docs/guides/getting-started/migrating-to-new-api-keys.md
5. https://content-security-policy.com/examples/meta (site de terceiros)
6. https://github.com/orgs/supabase/discussions/3765 (discussão da comunidade)
7. https://supabase.com/docs/guides/platform/free-project-pausing.md
9. https://blog.nubank.com.br/data-de-vencimento-data-fechamento-cartao-de-credito/ (regra de um emissor)

Vista só no resultado da busca:

8. https://supabase.com/changelog/27497-paused-free-plan-projects-are-restorable-for-90-days

**Não verificado na web:** S8, S9, SRI, cabeçalhos do Pages, backup do plano free e a maior parte da seção 2.
