# Finance Control

Sistema web de controle financeiro pessoal. Mostra quanto você tem, quanto gasta, onde gasta e o que ainda vai vencer.

Feito com HTML, CSS e JavaScript puros, sem framework e sem etapa de build. O site fica no GitHub Pages; os dados, o login e as regras ficam no Supabase.

## Funcionalidades

- **Painel** do mês: saldo, receitas, despesas, próximas contas, últimas movimentações e gráficos
- **Receitas, despesas e transferências** entre contas, com lançamento rápido
- **Contas a pagar** com recorrência semanal, mensal ou anual, aviso de atraso e opção de desfazer o pagamento
- **Cartões de crédito** com limite, faturas, parcelas e estornos, sem contar a despesa duas vezes ao pagar a fatura
- **Histórico** com busca, filtros, edição e exclusão
- **Planejamento**: metas, limite mensal de gastos, economia e evolução do patrimônio
- **Relatórios** mensais e anuais, com exportação em CSV
- Tema escuro, para computador e celular

## Tecnologias

HTML5, CSS3, JavaScript (ES Modules), Supabase (Auth, PostgreSQL e Row Level Security) e Chart.js.

## Segurança

- Cada usuário só acessa os próprios registros, por regras de RLS no banco.
- As regras de negócio e as somas rodam no banco, não no navegador.
- Este repositório não contém dados financeiros nem chaves secretas. A chave `sb_publishable_` em `js/config/config.js` é pública por natureza.

> Vai usar uma cópia deste projeto? Crie o seu próprio projeto no Supabase e troque a URL e a chave, como no passo 3 abaixo.

## Instalação (cerca de 20 minutos)

### 1. Banco de dados
1. Crie um projeto **novo e dedicado** em [supabase.com](https://supabase.com). Região sugerida: São Paulo.
2. Abra **SQL Editor**, cole todo o conteúdo de `database/install.sql` e execute **uma vez**.
   Prefere por partes? Rode `database/migrations/001` a `004`, na ordem. É o mesmo conteúdo.

### 2. Seu usuário
1. **Authentication → Users → Add user**: crie seu usuário com e-mail e uma senha longa (10 caracteres ou mais) e marque a confirmação automática.
2. **Authentication → Sign In / Providers**: **desligue "Allow new users to sign up"**. Sem isso, qualquer pessoa com o endereço do site poderia criar uma conta no seu projeto (sem ver seus dados, mas ocupando seu banco).
3. **Authentication → URL Configuration**: em *Site URL* e *Redirect URLs*, coloque o endereço da página de login:
   `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/login.html`. É usado na recuperação de senha.

### 3. Ligar o site ao banco
Em **Settings → API Keys** copie a chave **publishable** (`sb_publishable_...`). A URL do projeto tem a forma `https://xxxx.supabase.co`. Troque em **três arquivos**:

| Arquivo | O que trocar |
|---|---|
| `js/config/config.js` | a URL e a chave |
| `index.html` | `https://SEU-PROJETO.supabase.co`, na linha `Content-Security-Policy` |
| `login.html` | o mesmo endereço, na mesma linha |

Se um deles ficar diferente, a tela de login avisa qual.

### 4. Publicar no GitHub Pages
1. Crie um repositório e envie **todo o conteúdo desta pasta** (o `index.html` na raiz, junto com o arquivo oculto `.nojekyll`).
2. **Settings → Pages → Deploy from a branch**, escolha `main` e `/ (root)`.
3. Abra `https://SEU-USUARIO.github.io/SEU-REPOSITORIO/`.
4. Siga o checklist de `docs/CHECKLIST.md`.

No plano gratuito do GitHub, o Pages exige repositório público. Isso é seguro aqui: o código não contém nenhum dado seu.

### Rodar no computador
Abrir o arquivo com dois cliques não funciona, porque o navegador bloqueia módulos. Com o Python instalado, rode dentro da pasta do projeto e acesse `http://localhost:8000`:

```
py -m http.server 8000
```

No Mac ou Linux, use `python3` no lugar de `py`.

## Credenciais: o que pode e o que não pode

- A chave **publishable** (ou a antiga *anon*) é pública por natureza. Ela só abre a porta; quem decide o que cada pessoa vê é o RLS do banco.
- **Nunca** coloque no site ou no GitHub uma chave **secret** (`sb_secret_...`), a `service_role` ou a senha do banco. Elas ignoram o RLS. O sistema se recusa a iniciar se reconhecer uma chave dessas; se já publicou uma, revogue-a no painel.
- Sua senha nunca passa pelo código do projeto: vai direto para o Supabase Auth.

## Como o sistema faz as contas

- **Compra no cartão é a despesa.** Cada parcela conta no seu mês. **Pagar a fatura não é despesa**: só tira dinheiro da conta e reduz a dívida.
- **Conta a pagar** pertence ao mês do vencimento. O saldo só muda na data do pagamento. Pagar altera o mesmo registro, por isso não há como duplicar.
- Compra **no dia do fechamento** vai para a próxima fatura. Se o seu banco fizer diferente, escolha a fatura no lançamento.
- O pagamento do cartão quita primeiro a fatura mais antiga. Parcial, adiantado e estorno se ajustam sozinhos.
- **Saldo disponível**: contas marcadas para somar. **Patrimônio financeiro**: todas as contas menos a dívida total dos cartões.
- Contas no dia 29, 30 ou 31 caem no último dia dos meses curtos e depois voltam ao dia original.
- Metas marcam progresso; não movem nem somam dinheiro.

- Ao mudar os dias do cartão, a última fatura fechada e a aberta ficam como estavam. Uma compra retroativa de meses anteriores a essas usa os dias novos: confira a fatura no lançamento.

### Saldo inicial
Ao criar a conta, use a data de hoje e o saldo que o banco mostra agora. Se quiser lançar dias anteriores, recue a data e informe o saldo que havia **naquele dia**; senão, gastos antigos seriam descontados duas vezes.

### Começando com o cartão já em uso
- Parcelamento em andamento: lance a compra com a **data original**, o número de parcelas e, em *Mais opções*, marque **Já começou antes de usar o sistema**.
- Fatura antiga sem detalhar: **Cartões → Registrar dívida anterior**.

## Cuidados

- **Backup:** não conte com cópias automáticas no plano gratuito. Baixe de tempos em tempos em **Ajustes → Seus dados** e guarde fora do repositório. O arquivo JSON serve de cópia; não há tela para restaurá-lo. Mantenha *Max rows* do Supabase em 1.000 (padrão).
- **Pausa:** o Supabase pode pausar projetos gratuitos com pouca atividade em 7 dias e avisa por e-mail. Os dados continuam lá; reative no painel.
- **Endereço compartilhado:** todos os seus sites em `usuario.github.io` dividem o mesmo armazenamento do navegador, inclusive a sessão de login. Não publique código de terceiros na mesma conta, ou use um domínio próprio.
- Em computador de outras pessoas, use **Sair** ao terminar.

## Estrutura

```
index.html, login.html     páginas (o painel é a rota #/painel de index.html)
css/                       global, componentes, telas, login, responsivo
js/config                  URL, chave e cliente do Supabase
js/services                acesso ao banco: login, lançamentos, contas, cartões, relatórios
js/components              formulários, janelas, gráficos, listas
js/pages                   uma tela por arquivo
js/utils                   valores, datas, erros, CSV, ícones
vendor/                    supabase-js 2.121.0 e Chart.js 4.6.3 (cópias fixas, sem CDN)
database/                  install.sql e migrations/ documentadas
docs/                      pesquisas, arquitetura, auditoria, aprovação, checklist
tests/                     testes de banco e de tela (só para desenvolvimento)
```

Toda soma é feita no banco, em decimal exato. As regras de negócio ficam em `003_functions.sql`; os números das telas, em `004_views_reports.sql`.

## Testes (opcional, para quem for mexer no código)

Exigem PostgreSQL 16, Node, `npm i pg` e Playwright. `tests/pg.sh` cria um banco local que imita o Supabase; `tests/server.js` é um **simulador** das APIs de login e dados, não o servidor real do Supabase. Os caminhos no início desses arquivos precisam ser ajustados à sua máquina.
