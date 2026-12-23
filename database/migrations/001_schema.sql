-- 001_schema.sql: tabelas, restrições e índices do Finance Control.
-- Rode os arquivos na ordem (001 a 004), uma única vez, num projeto Supabase dedicado.
-- Referência: docs/03-arquitetura.md, seção 3.
begin;

create table public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  type text not null default 'checking' check (type in ('checking','savings','cash','investment','other')),
  opening_balance numeric(14,2) not null default 0 check (opening_balance > -1000000000000 and opening_balance < 1000000000000),
  opening_date date not null check (opening_date between '2000-01-01' and '2100-12-31'),
  is_available boolean not null default true,          -- false = reserva/investimento: fora do "saldo disponível"
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index accounts_name_uk on public.accounts (user_id, lower(name));

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  kind text not null check (kind in ('income','expense')),
  color text not null default '#9c9c9c' check (color ~ '^#[0-9a-f]{6}$'),
  icon text not null default 'tag' check (char_length(icon) <= 30),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index categories_name_uk on public.categories (user_id, kind, lower(name));

create table public.credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  credit_limit numeric(14,2) not null check (credit_limit >= 0 and credit_limit < 1000000000000),
  closing_day smallint not null check (closing_day between 1 and 31),
  due_day smallint not null check (due_day between 1 and 31),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);
create unique index credit_cards_name_uk on public.credit_cards (user_id, lower(name));

-- Regra de repetição. As ocorrências viram transactions (conta) ou credit_card_purchases (cartão).
create table public.recurring_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('income','expense')),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0 and amount < 1000000000000),
  category_id uuid not null,
  account_id uuid,
  card_id uuid,
  payment_method text check (payment_method in ('pix','debit','cash','boleto','bank_transfer','other')),
  frequency text not null check (frequency in ('weekly','monthly','yearly')),
  start_date date not null check (start_date between '2000-01-01' and '2100-12-31'),
  end_date date,
  next_n integer not null default 0 check (next_n >= 0),  -- próxima ocorrência a gerar: nada é gerado duas vezes
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  check (num_nonnulls(account_id, card_id) = 1),
  check (card_id is null or kind = 'expense'),
  foreign key (user_id, category_id) references public.categories (user_id, id),
  foreign key (user_id, account_id) references public.accounts (user_id, id),
  foreign key (user_id, card_id) references public.credit_cards (user_id, id)
);
create index recurring_category_ix on public.recurring_transactions (user_id, category_id);
create index recurring_account_ix on public.recurring_transactions (user_id, account_id);
create index recurring_card_ix on public.recurring_transactions (user_id, card_id);

-- Receitas, despesas, contas a pagar (despesa pendente), transferências e pagamentos de cartão.
-- Pagar uma conta atualiza a MESMA linha: não existe segunda movimentação a duplicar.
create table public.transactions (
  id uuid primary key default gen_random_uuid(),        -- gerado no cliente: chave de idempotência
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  kind text not null check (kind in ('income','expense','transfer','card_payment')),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  amount numeric(14,2) not null check (amount > 0 and amount < 1000000000000),
  event_date date not null check (event_date between '2000-01-01' and '2100-12-31'),
  due_date date check (due_date between '2000-01-01' and '2100-12-31'),
  status text not null check (status in ('pending','paid','cancelled')),
  paid_on date,
  paid_amount numeric(14,2) check (paid_amount > 0 and paid_amount < 1000000000000),
  account_id uuid not null,
  to_account_id uuid,
  card_id uuid,
  category_id uuid,
  payment_method text check (payment_method in ('pix','debit','cash','boleto','bank_transfer','other')),
  recurring_id uuid,
  occurrence_date date,
  notes text check (char_length(notes) <= 500),
  competence_date date generated always as (coalesce(due_date, event_date)) stored,
  effective_amount numeric(14,2) generated always as (coalesce(paid_amount, amount)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (recurring_id, occurrence_date),
  check ((status = 'paid') = (paid_on is not null and paid_amount is not null)),
  check ((paid_on is null) = (paid_amount is null)),
  check ((recurring_id is null) = (occurrence_date is null)),
  check (kind <> 'expense' or status <> 'pending' or due_date is not null),
  constraint transactions_shape check (case kind
    when 'transfer' then to_account_id is not null and to_account_id <> account_id and card_id is null
                         and category_id is null and due_date is null and status = 'paid'
    when 'card_payment' then card_id is not null and to_account_id is null
                         and category_id is null and due_date is null and status = 'paid'
    else category_id is not null and to_account_id is null and card_id is null end),
  foreign key (user_id, account_id) references public.accounts (user_id, id),
  foreign key (user_id, to_account_id) references public.accounts (user_id, id),
  foreign key (user_id, card_id) references public.credit_cards (user_id, id),
  foreign key (user_id, category_id) references public.categories (user_id, id),
  foreign key (user_id, recurring_id) references public.recurring_transactions (user_id, id)
);
create index transactions_competence_ix on public.transactions (user_id, competence_date desc, id);
create index transactions_account_ix on public.transactions (user_id, account_id, paid_on);
create index transactions_to_account_ix on public.transactions (user_id, to_account_id) where to_account_id is not null;
create index transactions_card_ix on public.transactions (user_id, card_id) where card_id is not null;
create index transactions_category_ix on public.transactions (user_id, category_id);
create index transactions_pending_ix on public.transactions (user_id, due_date) where status = 'pending';

-- Situação e total da fatura são sempre calculados (view v_invoices), nunca gravados.
create table public.credit_card_invoices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id uuid not null,
  ref_month date not null check (extract(day from ref_month) = 1),  -- mês do fechamento
  closing_date date not null,
  due_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (card_id, ref_month),
  check (due_date >= closing_date),
  foreign key (user_id, card_id) references public.credit_cards (user_id, id) on delete cascade
);

create table public.credit_card_purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  card_id uuid not null,
  kind text not null default 'purchase' check (kind in ('purchase','refund','opening')),
  description text not null check (char_length(btrim(description)) between 1 and 120),
  category_id uuid,
  purchase_date date not null check (purchase_date between '2000-01-01' and '2100-12-31'),
  total_amount numeric(14,2) not null check (total_amount > 0 and total_amount < 1000000000000),
  installments_total smallint not null default 1 check (installments_total between 1 and 72),
  first_installment smallint not null default 1,
  refund_of uuid,
  recurring_id uuid,
  occurrence_date date,
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (recurring_id, occurrence_date),
  check (first_installment between 1 and installments_total),
  check ((kind = 'opening') = (category_id is null)),
  check ((kind = 'refund') = (refund_of is not null)),
  check ((recurring_id is null) = (occurrence_date is null)),
  foreign key (user_id, card_id) references public.credit_cards (user_id, id),
  foreign key (user_id, category_id) references public.categories (user_id, id),
  foreign key (user_id, refund_of) references public.credit_card_purchases (user_id, id),
  foreign key (user_id, recurring_id) references public.recurring_transactions (user_id, id)
);
create index purchases_card_ix on public.credit_card_purchases (user_id, card_id, purchase_date);
create index purchases_category_ix on public.credit_card_purchases (user_id, category_id);
create index purchases_refund_ix on public.credit_card_purchases (refund_of) where refund_of is not null;

create table public.credit_card_installments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  purchase_id uuid not null,
  invoice_id uuid not null,
  number smallint not null check (number >= 1),
  amount numeric(14,2) not null check (amount <> 0 and abs(amount) < 1000000000000),  -- negativo em estorno
  competence_date date not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (purchase_id, number),
  foreign key (user_id, purchase_id) references public.credit_card_purchases (user_id, id) on delete cascade,
  foreign key (user_id, invoice_id) references public.credit_card_invoices (user_id, id)
);
create index installments_competence_ix on public.credit_card_installments (user_id, competence_date);
create index installments_invoice_ix on public.credit_card_installments (user_id, invoice_id);

create table public.financial_goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 60),
  target_amount numeric(14,2) not null check (target_amount > 0 and target_amount < 1000000000000),
  current_amount numeric(14,2) not null default 0 check (current_amount >= 0 and current_amount < 1000000000000),
  target_date date check (target_date between '2000-01-01' and '2100-12-31'),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

-- Vale a linha do maior "month" <= mês consultado; amount nulo = sem limite dali em diante.
create table public.monthly_budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  month date not null check (extract(day from month) = 1),
  amount numeric(14,2) check (amount > 0 and amount < 1000000000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, id),
  unique (user_id, month)
);
commit;
