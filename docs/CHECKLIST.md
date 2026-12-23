# Checklist de testes no seu projeto

Os testes automáticos rodaram em PostgreSQL real, mas com um simulador das APIs do Supabase. Esta lista confirma o sistema **no seu projeto**. Leva uns 15 minutos.

## Segurança (faça primeiro)
- [ ] Abrir o site sem entrar leva à tela de login.
- [ ] Senha errada é recusada; a certa entra; **Sair** volta ao login.
- [ ] Em Authentication → Sign In / Providers, "Allow new users to sign up" está **desligado**.
- [ ] No SQL Editor, esta consulta devolve 10 linhas, todas com `true`:
  `select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r';`
- [ ] No painel do Supabase, Advisors → Security não mostra erro de RLS.
- [ ] "Esqueci minha senha" envia o e-mail e o link abre a tela de nova senha.

## Uso diário
- [ ] Criar a conta principal com a data de hoje e o saldo que o banco mostra agora. Lançar só o que acontecer depois. Para incluir dias anteriores, use a data mais antiga e o saldo **daquele** dia.
- [ ] Registrar "Guaraná, 8,50, Alimentação, Dinheiro". Aparece na hora e o saldo cai 8,50.
- [ ] Atualizar a página (F5): tudo continua lá.
- [ ] Entrar pelo celular: os mesmos dados aparecem.
- [ ] Registrar uma receita, editar o valor, excluir e conferir o saldo.

## Contas e recorrência
- [ ] Criar conta com vencimento futuro. O saldo **não** muda; o previsto muda.
- [ ] Pagar: o saldo cai uma vez só. Desfazer: volta.
- [ ] Criar "Internet, todo mês" e ver os próximos vencimentos em Contas.

## Cartão
- [ ] Compra de 300 em 3x: despesas do mês +100, limite −300, três faturas.
- [ ] Pagar a fatura: saldo cai, **despesas do mês não mudam**.
- [ ] Conferir a fatura com a do banco no primeiro mês.

## Planejamento e relatórios
- [ ] Meta de 10.000 com 2.000 guardados: 20% e faltam 8.000.
- [ ] Definir limite mensal e ver a barra no painel.
- [ ] Exportar o CSV e abrir no Excel ou Google Planilhas com acentos e vírgulas certos.
- [ ] Baixar a cópia completa em JSON e guardar fora do GitHub.
