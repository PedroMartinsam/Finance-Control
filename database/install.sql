-- install.sql: os quatro arquivos de migrations/ reunidos, para colar de uma vez no SQL Editor.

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
-- 002_security.sql: funções internas, RLS, permissões e gatilhos.
begin;

create schema if not exists app;                        -- não exposto pela API
revoke all on schema app from public;
grant usage on schema app to authenticated;

create function app.today() returns date language sql stable set search_path = '' as
$$ select (now() at time zone 'America/Sao_Paulo')::date $$;

-- Texto para busca: sem acentos e em minúsculas ("guarana" encontra "Guaraná").
create function app.fold(p text) returns text language sql immutable set search_path = '' as $$
  select lower(regexp_replace(normalize(p, NFD), U&'[\0300-\036F]', '', 'g')) $$;   -- mesma regra de fold() em transactions.js

create function app.uid() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'SEM_SESSAO'; end if;
  return auth.uid();
end $$;

-- Toda RPC de escrita começa por aqui: exige sessão e libera a guarda só nesta transação.
create function app.begin_write() returns uuid language plpgsql set search_path = '' as $$
begin
  perform set_config('app.via_rpc', 'on', true);
  return app.uid();
end $$;

create function app.touch() returns trigger language plpgsql set search_path = '' as
$$ begin new.updated_at := clock_timestamp(); return new; end $$;

-- Impede que o navegador grave direto (REST) nas tabelas com regras de negócio.
create function app.guard_rpc() returns trigger language plpgsql set search_path = '' as $$
begin
  if current_user = 'authenticated' and coalesce(current_setting('app.via_rpc', true), '') <> 'on' then
    raise exception 'ESCRITA_DIRETA';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;

create function app.check_account_row() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.opening_date > app.today() then raise exception 'DATA_FUTURA'; end if;
  if tg_op = 'UPDATE' then
    if new.opening_date > old.opening_date and exists (
      select 1 from public.transactions t
      where t.user_id = new.user_id and (t.account_id = new.id or t.to_account_id = new.id) and t.paid_on < new.opening_date)
    then raise exception 'DATA_ANTES_DO_SALDO_INICIAL'; end if;
    if new.archived_at is not null and old.archived_at is null and exists (
      select 1 from public.recurring_transactions r
      where r.user_id = new.user_id and r.account_id = new.id and (r.end_date is null or r.end_date >= app.today()))
    then raise exception 'CONTA_COM_RECORRENCIA'; end if;
  end if;
  return new;
end $$;
create trigger check_account before insert or update on public.accounts for each row execute function app.check_account_row();

do $$
declare t text;
begin
  foreach t in array array['accounts','categories','credit_cards','recurring_transactions','transactions',
    'credit_card_invoices','credit_card_purchases','credit_card_installments','financial_goals','monthly_budgets'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy dono on public.%I for all to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id)', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('create trigger touch before update on public.%I for each row execute function app.touch()', t);
  end loop;
  foreach t in array array['credit_cards','recurring_transactions','transactions','credit_card_invoices','credit_card_purchases','credit_card_installments'] loop
    execute format('create trigger a_guard before insert or update or delete on public.%I for each row execute function app.guard_rpc()', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

-- Escrita direta permitida só nos cadastros simples, e só nas colunas editáveis.
grant select, insert, delete on public.accounts, public.categories, public.financial_goals, public.monthly_budgets to authenticated;
grant update (name, type, opening_balance, opening_date, is_available, archived_at) on public.accounts to authenticated;
grant update (name, color, icon, archived_at) on public.categories to authenticated;
grant update (name, target_amount, current_amount, target_date, archived_at) on public.financial_goals to authenticated;
grant update (month, amount) on public.monthly_budgets to authenticated;

revoke execute on all functions in schema app from public;
grant execute on all functions in schema app to authenticated;
commit;
-- 003_functions.sql: regras de negócio. Todas SECURITY INVOKER: o RLS continua valendo dentro delas.
-- Erros saem como código estável em "message"; js/utils/errors.js traduz.
begin;

-- ---------- validações compartilhadas ----------
create function app.check_money(p numeric, p_field text) returns void language plpgsql immutable set search_path = '' as $$
begin
  if p is null or p = 'NaN' or p <= 0 or p >= 1000000000000 or round(p, 2) <> p then
    raise exception 'DADOS_INVALIDOS' using detail = p_field;
  end if;
end $$;

create function app.check_account(p_id uuid, p_paid_on date, p_keep uuid) returns void language plpgsql stable set search_path = '' as $$
declare a public.accounts;
begin
  select * into a from public.accounts where id = p_id;
  if not found or (a.archived_at is not null and p_id is distinct from p_keep) then raise exception 'CONTA_INVALIDA'; end if;
  if p_paid_on < a.opening_date then raise exception 'DATA_ANTES_DO_SALDO_INICIAL' using detail = to_char(a.opening_date, 'YYYY-MM-DD'); end if;
end $$;

create function app.check_category(p_id uuid, p_kind text, p_keep uuid) returns text language plpgsql stable set search_path = '' as $$
declare c public.categories;
begin
  select * into c from public.categories where id = p_id;
  if not found or c.kind <> p_kind or (c.archived_at is not null and p_id is distinct from p_keep) then raise exception 'CATEGORIA_INVALIDA'; end if;
  return c.name;
end $$;

-- ---------- lançamentos ----------
create function public.init_user() returns void language plpgsql set search_path = '' as $$
begin
  perform app.uid();
  if exists (select 1 from public.categories) then return; end if;
  insert into public.categories (name, kind, color, icon) values
    ('Alimentação','expense','#e76624','utensils'), ('Moradia','expense','#338ced','home'),
    ('Transporte','expense','#00a888','bus'), ('Combustível','expense','#d28e05','fuel'),
    ('Saúde','expense','#e24d8b','heart'), ('Educação','expense','#9887ef','book'),
    ('Lazer','expense','#0aac23','smile'), ('Assinaturas','expense','#5aa9b8','repeat'),
    ('Compras','expense','#c77d4f','bag'), ('Cartão de crédito','expense','#8a94a6','card'),
    ('Contas fixas','expense','#6f8fc9','file'), ('Outros','expense','#8d8d85','tag'),
    ('Salário','income','#20a890','wallet'), ('Freelances','income','#338ced','laptop'),
    ('Serviços extras','income','#d28e05','tool'), ('Comissões','income','#9887ef','percent'),
    ('Rendimentos','income','#0aac23','trend'), ('Outras receitas','income','#8d8d85','tag')
  on conflict do nothing;
end $$;

create function public.save_transaction(
  p_id uuid, p_kind text, p_description text, p_amount numeric, p_account_id uuid,
  p_to_account_id uuid, p_category_id uuid, p_payment_method text, p_event_date date, p_due_date date,
  p_status text, p_paid_on date, p_paid_amount numeric, p_notes text, p_updated_at timestamptz)
returns public.transactions language plpgsql set search_path = '' as $$
declare
  v_old public.transactions; v public.transactions; v_name text; v_same boolean;
begin
  perform app.begin_write();
  if p_id is null or p_event_date is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  if p_kind is null or p_kind not in ('income','expense','transfer') then raise exception 'DADOS_INVALIDOS' using detail = 'tipo'; end if;
  perform app.check_money(p_amount, 'valor');

  select * into v_old from public.transactions where id = p_id for update;
  if not found then
    v_old := null;
    if p_updated_at is not null then raise exception 'NAO_ENCONTRADO'; end if;
  elsif v_old.kind <> p_kind then raise exception 'DADOS_INVALIDOS' using detail = 'tipo';
  end if;

  v.kind := p_kind; v.amount := p_amount; v.event_date := p_event_date; v.account_id := p_account_id;
  v.payment_method := p_payment_method; v.notes := nullif(btrim(p_notes), '');
  if p_kind = 'transfer' then
    v.status := 'paid'; v.paid_on := p_event_date; v.paid_amount := p_amount; v.to_account_id := p_to_account_id;
    v_name := 'Transferência';
    if p_to_account_id is null or p_to_account_id = p_account_id then raise exception 'CONTA_INVALIDA'; end if;
    perform app.check_account(p_to_account_id, p_event_date, v_old.to_account_id);
  else
    v.category_id := p_category_id; v.due_date := p_due_date; v.status := coalesce(p_status, 'paid');
    v_name := app.check_category(p_category_id, p_kind, v_old.category_id);
    if v.status = 'paid' then
      v.paid_on := coalesce(p_paid_on, p_event_date); v.paid_amount := coalesce(p_paid_amount, p_amount);
      perform app.check_money(v.paid_amount, 'valor pago');
    elsif v.status = 'cancelled' and v_old.status is distinct from 'cancelled' then
      raise exception 'DADOS_INVALIDOS' using detail = 'status';
    end if;
    if p_kind = 'expense' and v.status = 'pending' then v.due_date := coalesce(p_due_date, p_event_date); end if;
  end if;
  if v.paid_on > app.today() then raise exception 'DATA_FUTURA'; end if;
  perform app.check_account(p_account_id, v.paid_on, v_old.account_id);
  v.description := coalesce(nullif(btrim(p_description), ''), v_name);

  if v_old.id is null then
    insert into public.transactions (id, kind, description, amount, event_date, due_date, status, paid_on, paid_amount,
      account_id, to_account_id, category_id, payment_method, notes)
    values (p_id, v.kind, v.description, v.amount, v.event_date, v.due_date, v.status, v.paid_on, v.paid_amount,
      v.account_id, v.to_account_id, v.category_id, v.payment_method, v.notes)
    on conflict (id) do nothing returning * into v_old;
    if found then return v_old; end if;
    select * into v_old from public.transactions where id = p_id;   -- reenvio simultâneo
    if not found then raise exception 'JA_REGISTRADO'; end if;
  end if;

  v_same := (v_old.description, v_old.amount, v_old.event_date, v_old.due_date, v_old.status, v_old.paid_on, v_old.paid_amount,
             v_old.account_id, v_old.to_account_id, v_old.category_id, v_old.payment_method, v_old.notes)
    is not distinct from (v.description, v.amount, v.event_date, v.due_date, v.status, v.paid_on, v.paid_amount,
             v.account_id, v.to_account_id, v.category_id, v.payment_method, v.notes);
  if v_same then return v_old; end if;                              -- reenvio do mesmo conteúdo
  if p_updated_at is null then raise exception 'JA_REGISTRADO'; end if;
  if v_old.updated_at <> p_updated_at then raise exception 'DESATUALIZADO'; end if;

  update public.transactions set description = v.description, amount = v.amount, event_date = v.event_date, due_date = v.due_date,
    status = v.status, paid_on = v.paid_on, paid_amount = v.paid_amount, account_id = v.account_id, to_account_id = v.to_account_id,
    category_id = v.category_id, payment_method = v.payment_method, notes = v.notes
  where id = p_id returning * into v_old;
  return v_old;
end $$;

create function public.pay_transaction(p_id uuid, p_paid_on date, p_account_id uuid, p_amount numeric)
returns public.transactions language plpgsql set search_path = '' as $$
declare v public.transactions;
begin
  perform app.begin_write();
  select * into v from public.transactions where id = p_id and kind in ('income','expense') for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if v.status = 'cancelled' then raise exception 'CANCELADO'; end if;
  if v.status = 'paid' then
    if (v.paid_on, v.account_id, v.paid_amount) is not distinct from (p_paid_on, p_account_id, p_amount) then return v; end if;
    raise exception 'JA_PAGO';
  end if;
  perform app.check_money(p_amount, 'valor');
  if p_paid_on is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  if p_paid_on > app.today() then raise exception 'DATA_FUTURA'; end if;
  perform app.check_account(p_account_id, p_paid_on, v.account_id);
  update public.transactions set status = 'paid', paid_on = p_paid_on, paid_amount = p_amount, account_id = p_account_id
  where id = p_id returning * into v;
  return v;
end $$;

create function public.undo_payment(p_id uuid) returns public.transactions language plpgsql set search_path = '' as $$
declare v public.transactions;
begin
  perform app.begin_write();
  select * into v from public.transactions where id = p_id and kind in ('income','expense') for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if v.status <> 'paid' then return v; end if;
  update public.transactions set status = 'pending', paid_on = null, paid_amount = null,
    due_date = case when kind = 'expense' then coalesce(due_date, event_date) else due_date end
  where id = p_id returning * into v;
  return v;
end $$;

create function public.set_cancelled(p_id uuid, p_cancelled boolean) returns public.transactions language plpgsql set search_path = '' as $$
declare v public.transactions;
begin
  perform app.begin_write();
  select * into v from public.transactions where id = p_id and kind in ('income','expense') for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  if v.status = 'paid' then raise exception 'JA_PAGO'; end if;
  update public.transactions set status = case when p_cancelled then 'cancelled' else 'pending' end,
    due_date = case when kind = 'expense' then coalesce(due_date, event_date) else due_date end
  where id = p_id returning * into v;
  return v;
end $$;

create function public.delete_transaction(p_id uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform app.begin_write();
  delete from public.transactions where id = p_id;
  return found;
end $$;

-- ---------- faturas ----------
create function app.day_in_month(p_month date, p_day int) returns date language sql immutable set search_path = '' as
$$ select p_month + least(p_day, extract(day from (p_month + interval '1 month' - interval '1 day'))::int) - 1 $$;

create function app.closing_for(p_card public.credit_cards, p_ref date) returns date language sql immutable set search_path = '' as
$$ select app.day_in_month(p_ref, p_card.closing_day) $$;

create function app.due_for(p_card public.credit_cards, p_ref date) returns date language sql immutable set search_path = '' as
$$ select app.day_in_month(case when p_card.due_day > p_card.closing_day then p_ref else (p_ref + interval '1 month')::date end, p_card.due_day) $$;

create function app.ensure_invoice(p_card_id uuid, p_ref date) returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid; c public.credit_cards; v_prev date; v_close date;
begin
  select id into v_id from public.credit_card_invoices where card_id = p_card_id and ref_month = p_ref;
  if found then return v_id; end if;
  select * into c from public.credit_cards where id = p_card_id;
  select max(closing_date) into v_prev from public.credit_card_invoices where card_id = p_card_id and ref_month < p_ref;
  v_close := greatest(app.closing_for(c, p_ref), v_prev + 1);
  insert into public.credit_card_invoices (card_id, ref_month, closing_date, due_date)
  values (p_card_id, p_ref, v_close, greatest(app.due_for(c, p_ref), v_close))
  on conflict (card_id, ref_month) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.credit_card_invoices where card_id = p_card_id and ref_month = p_ref; end if;
  return v_id;
end $$;

-- Mês de referência da fatura que recebe uma compra feita em p_date: menor fechamento ESTRITAMENTE depois da data.
create function app.ref_for(p_card_id uuid, p_date date) returns date language plpgsql stable set search_path = '' as $$
declare c public.credit_cards; v_ref date; v_close date; i int;
begin
  select * into c from public.credit_cards where id = p_card_id;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  for i in -1..3 loop
    v_ref := (date_trunc('month', p_date) + make_interval(months => i))::date;
    select closing_date into v_close from public.credit_card_invoices where card_id = p_card_id and ref_month = v_ref;
    if not found then v_close := app.closing_for(c, v_ref); end if;
    if v_close > p_date then return v_ref; end if;
  end loop;
  raise exception 'DADOS_INVALIDOS' using detail = 'data';
end $$;

-- Consulta usada pela tela para mostrar em qual fatura a compra vai cair, sem gravar nada.
create function public.preview_invoice(p_card_id uuid, p_date date) returns json language plpgsql stable set search_path = '' as $$
declare v_ref date; c public.credit_cards; v json;
begin
  perform app.uid();
  v_ref := app.ref_for(p_card_id, p_date);
  select * into c from public.credit_cards where id = p_card_id;
  select json_agg(json_build_object('ref_month', r.ref, 'closing_date', coalesce(i.closing_date, app.closing_for(c, r.ref)),
    'due_date', coalesce(i.due_date, app.due_for(c, r.ref)), 'suggested', r.ref = v_ref) order by r.ref) into v
  from (select (v_ref + make_interval(months => g))::date ref from generate_series(-1, 2) g) r
  left join public.credit_card_invoices i on i.card_id = p_card_id and i.ref_month = r.ref;
  return v;
end $$;

-- Recria as parcelas de uma compra. A diferença de centavos fica na primeira parcela lançada.
create function app.build_installments(p public.credit_card_purchases, p_first_ref date) returns void language plpgsql set search_path = '' as $$
declare n int := p.installments_total - p.first_installment + 1; v_base numeric(14,2); v_ref date; k int; v_num int;
begin
  if p.total_amount < n * 0.01 then raise exception 'DADOS_INVALIDOS' using detail = 'parcelas'; end if;
  v_base := trunc(p.total_amount / n, 2);
  v_ref := coalesce(p_first_ref, (app.ref_for(p.card_id, p.purchase_date) + make_interval(months => p.first_installment - 1))::date);
  delete from public.credit_card_installments where purchase_id = p.id;
  for k in 1..n loop
    v_num := p.first_installment + k - 1;
    insert into public.credit_card_installments (purchase_id, invoice_id, number, amount, competence_date)
    values (p.id, app.ensure_invoice(p.card_id, (v_ref + make_interval(months => k - 1))::date), v_num,
      (case when k = 1 then p.total_amount - v_base * (n - 1) else v_base end) * (case when p.kind = 'refund' then -1 else 1 end),
      (p.purchase_date + make_interval(months => v_num - 1))::date);
  end loop;
end $$;

-- ---------- recorrências ----------
create function app.occurrence(p_start date, p_freq text, n int) returns date language sql immutable set search_path = '' as $$
  select (case p_freq when 'weekly' then p_start + n * 7
    when 'monthly' then p_start + make_interval(months => n)          -- sempre a partir da âncora: 31/01, 28/02, 31/03
    else p_start + make_interval(years => n) end)::date $$;

create function app.generate_rule(p_id uuid) returns int language plpgsql set search_path = '' as $$
declare r public.recurring_transactions; v_limit date; v_date date; v_count int := 0; v_buy public.credit_card_purchases;
begin
  select * into r from public.recurring_transactions where id = p_id for update;
  v_limit := (date_trunc('month', app.today()) + interval '13 months' - interval '1 day')::date;
  loop
    v_date := app.occurrence(r.start_date, r.frequency, r.next_n);
    exit when v_date > v_limit or v_date > r.end_date;
    if r.card_id is null then
      insert into public.transactions (kind, description, amount, event_date, due_date, status, account_id, category_id, payment_method, recurring_id, occurrence_date, notes)
      values (r.kind, r.description, r.amount, v_date, v_date, 'pending', r.account_id, r.category_id, r.payment_method, r.id, v_date, r.notes);
    else
      insert into public.credit_card_purchases (card_id, description, category_id, purchase_date, total_amount, recurring_id, occurrence_date, notes)
      values (r.card_id, r.description, r.category_id, v_date, r.amount, r.id, v_date, r.notes) returning * into v_buy;
      perform app.build_installments(v_buy, null);
    end if;
    r.next_n := r.next_n + 1; v_count := v_count + 1;
  end loop;
  if v_count > 0 then update public.recurring_transactions set next_n = r.next_n where id = r.id; end if;
  return v_count;
end $$;

create function public.generate_recurring() returns int language plpgsql set search_path = '' as $$
declare v_id uuid; v_total int := 0;
begin
  perform app.begin_write();
  for v_id in select id from public.recurring_transactions where end_date is null or app.occurrence(start_date, frequency, next_n) <= end_date order by id loop
    v_total := v_total + app.generate_rule(v_id);
  end loop;
  return v_total;
end $$;

create function public.save_recurring(p_id uuid, p_kind text, p_description text, p_amount numeric, p_category_id uuid, p_account_id uuid, p_card_id uuid,
  p_payment_method text, p_frequency text, p_start_date date, p_end_date date, p_count int, p_notes text, p_first_paid boolean default false)
returns public.recurring_transactions language plpgsql set search_path = '' as $$
declare r public.recurring_transactions; v_name text; v_end date := p_end_date;
begin
  perform app.begin_write();
  perform app.check_money(p_amount, 'valor');
  if p_id is null or p_kind is null or p_kind not in ('income','expense') then raise exception 'DADOS_INVALIDOS' using detail = 'tipo'; end if;
  if p_frequency is null or p_frequency not in ('weekly','monthly','yearly') then raise exception 'DADOS_INVALIDOS' using detail = 'repetição'; end if;
  if p_start_date is null or p_start_date < app.today() - 366 or p_start_date > app.today() + 3660 then raise exception 'DADOS_INVALIDOS' using detail = 'data inicial'; end if;
  if num_nonnulls(p_account_id, p_card_id) <> 1 or (p_card_id is not null and p_kind <> 'expense') then raise exception 'CONTA_INVALIDA'; end if;
  if p_count is not null then
    if p_count not between 1 and 600 then raise exception 'DADOS_INVALIDOS' using detail = 'quantidade'; end if;
    v_end := app.occurrence(p_start_date, p_frequency, p_count - 1);
  end if;
  if v_end < p_start_date then raise exception 'DADOS_INVALIDOS' using detail = 'data final'; end if;
  select * into r from public.recurring_transactions where id = p_id;
  if found then
    v_name := app.check_category(p_category_id, p_kind, r.category_id);
    if (r.kind, r.description, r.amount, r.frequency, r.start_date, r.end_date, r.category_id, r.account_id, r.card_id, r.payment_method, r.notes)
      is not distinct from (p_kind, coalesce(nullif(btrim(p_description), ''), v_name), p_amount, p_frequency, p_start_date, v_end, p_category_id, p_account_id, p_card_id,
        case when p_card_id is null then p_payment_method end, nullif(btrim(p_notes), ''))
      and (p_card_id is not null or coalesce(p_first_paid, false) = exists (select 1 from public.transactions where recurring_id = p_id and occurrence_date = p_start_date and status = 'paid'))
    then return r; end if;
    raise exception 'JA_REGISTRADO';
  end if;
  v_name := app.check_category(p_category_id, p_kind, null);
  if p_account_id is not null then perform app.check_account(p_account_id, null, null);
  elsif not exists (select 1 from public.credit_cards where id = p_card_id and archived_at is null) then raise exception 'CONTA_INVALIDA'; end if;
  insert into public.recurring_transactions (id, kind, description, amount, category_id, account_id, card_id, payment_method, frequency, start_date, end_date, notes)
  values (p_id, p_kind, coalesce(nullif(btrim(p_description), ''), v_name), p_amount, p_category_id, p_account_id, p_card_id,
    case when p_card_id is null then p_payment_method end, p_frequency, p_start_date, v_end, nullif(btrim(p_notes), ''))
  on conflict (id) do nothing returning * into r;
  if r.id is null then
    select * into r from public.recurring_transactions where id = p_id;
    if not found then raise exception 'JA_REGISTRADO'; end if;
    return r;
  end if;
  perform app.generate_rule(p_id);
  if coalesce(p_first_paid, false) and p_account_id is not null then   -- "já paguei" vale para a primeira ocorrência
    if p_start_date > app.today() then raise exception 'DATA_FUTURA'; end if;
    perform app.check_account(p_account_id, p_start_date, null);
    update public.transactions set status = 'paid', paid_on = p_start_date, paid_amount = p_amount where recurring_id = p_id and occurrence_date = p_start_date;
  end if;
  return r;
end $$;

create function public.update_recurring(p_id uuid, p_from date, p_description text, p_amount numeric, p_category_id uuid, p_account_id uuid, p_payment_method text, p_notes text)
returns int language plpgsql set search_path = '' as $$
declare r public.recurring_transactions; v_desc text; v_n int;
begin
  perform app.begin_write();
  perform app.check_money(p_amount, 'valor');
  if p_from is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  select * into r from public.recurring_transactions where id = p_id for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  v_desc := coalesce(nullif(btrim(p_description), ''), app.check_category(p_category_id, r.kind, r.category_id));
  perform app.check_category(p_category_id, r.kind, r.category_id);
  if r.card_id is null then perform app.check_account(p_account_id, null, r.account_id); end if;
  update public.recurring_transactions set description = v_desc, amount = p_amount, category_id = p_category_id, notes = nullif(btrim(p_notes), ''),
    account_id = case when card_id is null then p_account_id end, payment_method = case when card_id is null then p_payment_method end where id = p_id;
  if r.card_id is null then
    update public.transactions set description = v_desc, amount = p_amount, category_id = p_category_id, account_id = p_account_id,
      payment_method = p_payment_method, notes = nullif(btrim(p_notes), '')
    where recurring_id = p_id and occurrence_date >= p_from and status = 'pending';
    get diagnostics v_n = row_count;
  else
    update public.credit_card_purchases set description = v_desc, total_amount = p_amount, category_id = p_category_id, notes = nullif(btrim(p_notes), '')
    where recurring_id = p_id and occurrence_date >= p_from and purchase_date > app.today();
    get diagnostics v_n = row_count;
    update public.credit_card_installments i set amount = p_amount from public.credit_card_purchases b
    where b.id = i.purchase_id and b.recurring_id = p_id and b.occurrence_date >= p_from and b.purchase_date > app.today();
  end if;
  return v_n;
end $$;

create function public.end_recurring(p_id uuid, p_from date) returns int language plpgsql set search_path = '' as $$
declare v_a int; v_b int;
begin
  perform app.begin_write();
  if p_from is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  update public.recurring_transactions set end_date = least(coalesce(end_date, p_from - 1), p_from - 1) where id = p_id;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  delete from public.transactions where recurring_id = p_id and occurrence_date >= p_from and status = 'pending';
  get diagnostics v_a = row_count;
  delete from public.credit_card_purchases where recurring_id = p_id and occurrence_date >= p_from and purchase_date > app.today();
  get diagnostics v_b = row_count;
  return v_a + v_b;
end $$;

-- ---------- cartões ----------
create function public.save_card(p_id uuid, p_name text, p_limit numeric, p_closing_day int, p_due_day int, p_archived boolean, p_updated_at timestamptz)
returns public.credit_cards language plpgsql set search_path = '' as $$
declare c public.credit_cards; v_open date; v_days boolean; i record; v_prev date; v_close date; b public.credit_card_purchases; r record;
begin
  perform app.begin_write();
  if p_id is null or nullif(btrim(p_name), '') is null then raise exception 'DADOS_INVALIDOS' using detail = 'nome'; end if;
  if p_limit is null or p_limit = 'NaN' or p_limit < 0 or round(p_limit, 2) <> p_limit then raise exception 'DADOS_INVALIDOS' using detail = 'limite'; end if;
  if p_closing_day is null or p_due_day is null or p_closing_day not between 1 and 31 or p_due_day not between 1 and 31 then
    raise exception 'DADOS_INVALIDOS' using detail = 'dias'; end if;
  select * into c from public.credit_cards where id = p_id for update;
  if not found then
    if p_updated_at is not null then raise exception 'NAO_ENCONTRADO'; end if;
    insert into public.credit_cards (id, name, credit_limit, closing_day, due_day) values (p_id, btrim(p_name), p_limit, p_closing_day, p_due_day)
    on conflict (id) do nothing returning * into c;
    if c.id is null then select * into c from public.credit_cards where id = p_id; end if;
    if c.id is null then raise exception 'JA_REGISTRADO'; end if;
    return c;
  end if;
  if (c.name, c.credit_limit, c.closing_day::int, c.due_day::int, c.archived_at is not null)
     is not distinct from (btrim(p_name), p_limit, p_closing_day, p_due_day, coalesce(p_archived, false)) then return c; end if;
  if p_updated_at is null then raise exception 'JA_REGISTRADO'; end if;
  if c.updated_at <> p_updated_at then raise exception 'DESATUALIZADO'; end if;

  -- só mexe nas faturas se os dias mudaram: datas ajustadas à mão não se perdem ao trocar nome ou limite
  v_days := (c.closing_day::int, c.due_day::int) is distinct from (p_closing_day, p_due_day);
  if v_days and not exists (select 1 from public.credit_card_purchases where card_id = p_id) then
    delete from public.credit_card_invoices where card_id = p_id;  -- cartão sem uso: era só correção de cadastro
    v_days := false;
  end if;
  if v_days then                                                   -- congela a última fechada e a aberta com os dias antigos
    v_open := app.ref_for(p_id, app.today());
    perform app.ensure_invoice(p_id, (v_open - interval '1 month')::date);
    perform app.ensure_invoice(p_id, v_open);
  end if;
  update public.credit_cards set name = btrim(p_name), credit_limit = p_limit, closing_day = p_closing_day, due_day = p_due_day,
    archived_at = case when coalesce(p_archived, false) then coalesce(archived_at, now()) end where id = p_id returning * into c;

  if v_days then
    select closing_date into v_prev from public.credit_card_invoices where card_id = p_id and ref_month = v_open;
    for i in select id, ref_month from public.credit_card_invoices where card_id = p_id and ref_month > v_open order by ref_month loop
      v_close := greatest(app.closing_for(c, i.ref_month), v_prev + 1);
      update public.credit_card_invoices set closing_date = v_close, due_date = greatest(app.due_for(c, i.ref_month), v_close) where id = i.id;
      v_prev := v_close;
    end loop;
    for b in select * from public.credit_card_purchases where card_id = p_id and purchase_date > app.today() loop
      perform app.build_installments(b, null);
    end loop;
  end if;
  if coalesce(p_archived, false) then                              -- cartão arquivado não recebe novas cobranças
    for r in select id from public.recurring_transactions where card_id = p_id and (end_date is null or end_date > app.today()) loop
      perform public.end_recurring(r.id, app.today() + 1);
    end loop;
  end if;
  return c;
end $$;

create function public.delete_card(p_id uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform app.begin_write();
  if exists (select 1 from public.credit_card_purchases where card_id = p_id) or exists (select 1 from public.transactions where card_id = p_id)
     or exists (select 1 from public.recurring_transactions where card_id = p_id) then raise exception 'EM_USO'; end if;
  delete from public.credit_cards where id = p_id;
  return found;
end $$;

create function public.set_invoice_dates(p_invoice_id uuid, p_closing date, p_due date) returns public.credit_card_invoices language plpgsql set search_path = '' as $$
declare i public.credit_card_invoices; c public.credit_cards; v_prev date; v_next date; v_pm date; v_nm date;
begin
  perform app.begin_write();
  select * into i from public.credit_card_invoices where id = p_invoice_id for update;
  if not found then raise exception 'NAO_ENCONTRADO'; end if;
  select * into c from public.credit_cards where id = i.card_id;
  v_pm := (i.ref_month - interval '1 month')::date; v_nm := (i.ref_month + interval '1 month')::date;
  select closing_date into v_prev from public.credit_card_invoices where card_id = i.card_id and ref_month = v_pm;
  select closing_date into v_next from public.credit_card_invoices where card_id = i.card_id and ref_month = v_nm;
  if p_closing is null or p_due is null or p_due < p_closing or p_due > p_closing + 60
     or p_closing <= coalesce(v_prev, app.closing_for(c, v_pm)) or p_closing >= coalesce(v_next, app.closing_for(c, v_nm)) then
    raise exception 'DATAS_DA_FATURA'; end if;
  update public.credit_card_invoices set closing_date = p_closing, due_date = p_due where id = p_invoice_id returning * into i;
  return i;
end $$;

create function public.save_purchase(p_id uuid, p_card_id uuid, p_kind text, p_description text, p_category_id uuid, p_purchase_date date, p_total numeric,
  p_installments int, p_first_installment int, p_first_ref_month date, p_notes text, p_updated_at timestamptz)
returns public.credit_card_purchases language plpgsql set search_path = '' as $$
declare v_old public.credit_card_purchases; v public.credit_card_purchases; v_name text; v_ref date; v_old_ref date;
begin
  perform app.begin_write();
  perform app.check_money(p_total, 'valor');
  if p_id is null or p_purchase_date is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  if p_kind is null or p_kind not in ('purchase','opening') then raise exception 'DADOS_INVALIDOS' using detail = 'tipo'; end if;
  if coalesce(p_installments, 1) not between 1 and 72 or coalesce(p_first_installment, 1) not between 1 and coalesce(p_installments, 1) then
    raise exception 'DADOS_INVALIDOS' using detail = 'parcelas'; end if;
  if p_first_ref_month is not null and extract(day from p_first_ref_month) <> 1 then raise exception 'DADOS_INVALIDOS' using detail = 'fatura'; end if;

  select * into v_old from public.credit_card_purchases where id = p_id for update;
  if not found then
    v_old := null;
    if p_updated_at is not null then raise exception 'NAO_ENCONTRADO'; end if;
  elsif v_old.kind <> p_kind then raise exception 'DADOS_INVALIDOS' using detail = 'tipo';
  end if;
  if p_purchase_date > app.today() and v_old.recurring_id is null then raise exception 'DATA_FUTURA'; end if;
  perform 1 from public.credit_cards where id = p_card_id and (archived_at is null or id = v_old.card_id);
  if not found then raise exception 'CONTA_INVALIDA'; end if;
  if p_kind = 'purchase' then v_name := app.check_category(p_category_id, 'expense', v_old.category_id); else v_name := 'Dívida anterior'; end if;

  v.card_id := p_card_id; v.description := coalesce(nullif(btrim(p_description), ''), v_name); v.purchase_date := p_purchase_date;
  v.category_id := case when p_kind = 'purchase' then p_category_id end; v.total_amount := p_total; v.notes := nullif(btrim(p_notes), '');
  v.installments_total := coalesce(p_installments, 1); v.first_installment := coalesce(p_first_installment, 1);
  v_ref := coalesce(p_first_ref_month, (app.ref_for(p_card_id, p_purchase_date) + make_interval(months => v.first_installment - 1))::date);
  -- a fatura escolhida à mão pode variar só um pouco em relação à calculada
  if abs(v_ref - (p_purchase_date + make_interval(months => v.first_installment - 1))::date) > 100 then raise exception 'DADOS_INVALIDOS' using detail = 'fatura'; end if;

  if v_old.id is null then
    insert into public.credit_card_purchases (id, card_id, kind, description, category_id, purchase_date, total_amount, installments_total, first_installment, notes)
    values (p_id, v.card_id, p_kind, v.description, v.category_id, v.purchase_date, v.total_amount, v.installments_total, v.first_installment, v.notes)
    on conflict (id) do nothing returning * into v_old;
    if found then perform app.build_installments(v_old, v_ref); return v_old; end if;
    select * into v_old from public.credit_card_purchases where id = p_id;
    if not found then raise exception 'JA_REGISTRADO'; end if;
  end if;

  select i.ref_month into v_old_ref from public.credit_card_installments p join public.credit_card_invoices i on i.id = p.invoice_id
    where p.purchase_id = p_id order by p.number limit 1;
  if (v_old.card_id, v_old.description, v_old.category_id, v_old.purchase_date, v_old.total_amount, v_old.installments_total, v_old.first_installment, v_old.notes, v_old_ref)
     is not distinct from (v.card_id, v.description, v.category_id, v.purchase_date, v.total_amount, v.installments_total, v.first_installment, v.notes, v_ref)
  then return v_old; end if;
  if p_updated_at is null then raise exception 'JA_REGISTRADO'; end if;
  if v_old.updated_at <> p_updated_at then raise exception 'DESATUALIZADO'; end if;
  if exists (select 1 from public.credit_card_purchases where refund_of = p_id) then
    if v_old.card_id <> v.card_id then raise exception 'TEM_ESTORNO'; end if;
    if v.total_amount < (select sum(total_amount) from public.credit_card_purchases where refund_of = p_id) then raise exception 'ESTORNO_EXCEDE'; end if;
    if v.purchase_date > (select min(purchase_date) from public.credit_card_purchases where refund_of = p_id) then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
    update public.credit_card_purchases set category_id = v.category_id where refund_of = p_id and category_id is distinct from v.category_id;
  end if;
  update public.credit_card_purchases set card_id = v.card_id, description = v.description, category_id = v.category_id, purchase_date = v.purchase_date,
    total_amount = v.total_amount, installments_total = v.installments_total, first_installment = v.first_installment, notes = v.notes
  where id = p_id returning * into v_old;
  perform app.build_installments(v_old, v_ref);
  return v_old;
end $$;

create function public.refund_purchase(p_id uuid, p_purchase_id uuid, p_amount numeric, p_date date, p_ref_month date)
returns public.credit_card_purchases language plpgsql set search_path = '' as $$
declare o public.credit_card_purchases; v public.credit_card_purchases;
begin
  perform app.begin_write();
  perform app.check_money(p_amount, 'valor');
  select * into o from public.credit_card_purchases where id = p_purchase_id and kind = 'purchase' for update;
  if not found or p_id is null then raise exception 'NAO_ENCONTRADO'; end if;
  select * into v from public.credit_card_purchases where id = p_id;
  if found then
    if (v.refund_of, v.total_amount, v.purchase_date) is not distinct from (p_purchase_id, p_amount, p_date) then return v; end if;
    raise exception 'JA_REGISTRADO';
  end if;
  if p_date is null or p_date < o.purchase_date then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  if p_date > app.today() then raise exception 'DATA_FUTURA'; end if;
  if p_ref_month is not null and (extract(day from p_ref_month) <> 1 or abs(p_ref_month - p_date) > 100) then raise exception 'DADOS_INVALIDOS' using detail = 'fatura'; end if;
  if p_amount + coalesce((select sum(total_amount) from public.credit_card_purchases where refund_of = p_purchase_id), 0) > o.total_amount then raise exception 'ESTORNO_EXCEDE'; end if;
  insert into public.credit_card_purchases (id, card_id, kind, description, category_id, purchase_date, total_amount, refund_of)
  values (p_id, o.card_id, 'refund', left('Estorno: ' || o.description, 120), o.category_id, p_date, p_amount, p_purchase_id)
  on conflict (id) do nothing returning * into v;
  if v.id is null then raise exception 'JA_REGISTRADO'; end if;
  perform app.build_installments(v, p_ref_month);
  return v;
end $$;

create function public.delete_purchase(p_id uuid) returns boolean language plpgsql set search_path = '' as $$
begin
  perform app.begin_write();
  if exists (select 1 from public.credit_card_purchases where refund_of = p_id) then raise exception 'TEM_ESTORNO'; end if;
  delete from public.credit_card_purchases where id = p_id;
  return found;
end $$;

-- O pagamento pertence ao CARTÃO e quita da fatura mais antiga para a mais nova. Não é despesa.
create function public.pay_card(p_id uuid, p_card_id uuid, p_account_id uuid, p_amount numeric, p_paid_on date, p_expected_open numeric default null)
returns public.transactions language plpgsql set search_path = '' as $$
declare c public.credit_cards; v public.transactions; v_open numeric;
begin
  perform app.begin_write();
  perform app.check_money(p_amount, 'valor');
  select * into c from public.credit_cards where id = p_card_id for update;
  if not found or p_id is null then raise exception 'NAO_ENCONTRADO'; end if;
  select * into v from public.transactions where id = p_id;
  if found then
    if (v.kind, v.card_id, v.account_id, v.paid_amount, v.paid_on) is not distinct from ('card_payment', p_card_id, p_account_id, p_amount, p_paid_on) then return v; end if;
    raise exception 'JA_REGISTRADO';
  end if;
  if p_paid_on is null then raise exception 'DADOS_INVALIDOS' using detail = 'data'; end if;
  if p_paid_on > app.today() then raise exception 'DATA_FUTURA'; end if;
  perform app.check_account(p_account_id, p_paid_on, null);
  select coalesce(sum(greatest(open_amount, 0)), 0) into v_open from public.v_invoices where card_id = p_card_id;
  if p_expected_open <> v_open then raise exception 'DESATUALIZADO'; end if;  -- outra aba já pagou ou lançou algo
  if p_amount > v_open then raise exception 'VALOR_ACIMA_DA_DIVIDA' using detail = v_open::text; end if;
  insert into public.transactions (id, kind, description, amount, event_date, status, paid_on, paid_amount, account_id, card_id)
  values (p_id, 'card_payment', left('Pagamento: ' || c.name, 120), p_amount, p_paid_on, 'paid', p_paid_on, p_amount, p_account_id, p_card_id)
  on conflict (id) do nothing returning * into v;
  if v.id is null then raise exception 'JA_REGISTRADO'; end if;
  return v;
end $$;
commit;
-- 004_views_reports.sql: views e consultas somadas no banco (o navegador nunca soma dinheiro).
begin;

-- Única fonte de receitas e despesas para painel, histórico, relatórios e CSV.
create view public.v_entries with (security_invoker = true) as
select t.id, 'transaction'::text as source, t.kind, t.competence_date as date, t.description, t.category_id, t.account_id, t.to_account_id, t.card_id,
  t.effective_amount as amount, t.status, t.due_date, t.paid_on, t.payment_method, null::text as installment_label, null::uuid as purchase_id, t.recurring_id, t.notes, t.created_at, app.fold(t.description) as search_text,
  case when t.kind = 'income' and t.status <> 'cancelled' then t.effective_amount else 0 end as income_amount,
  case when t.kind = 'expense' and t.status <> 'cancelled' then t.effective_amount else 0 end as expense_amount
from public.transactions t
union all
select p.id, 'installment', 'card_' || b.kind, p.competence_date, b.description, b.category_id, null, null, b.card_id,
  abs(p.amount), 'card', i.due_date, null, 'credit', case when b.installments_total > 1 then p.number || '/' || b.installments_total end, b.id, b.recurring_id, b.notes, b.created_at, app.fold(b.description),
  0, case when b.kind = 'opening' then 0 else p.amount end
from public.credit_card_installments p
join public.credit_card_purchases b on b.id = p.purchase_id
join public.credit_card_invoices i on i.id = p.invoice_id;

create function app.balances(p_date date) returns table (account_id uuid, is_available boolean, balance numeric) language sql stable set search_path = '' as $$
  select a.id, a.is_available, a.opening_balance + coalesce((
    select sum(case when t.account_id = a.id then (case when t.kind = 'income' then t.paid_amount else -t.paid_amount end) else t.paid_amount end)
    from public.transactions t where t.status = 'paid' and t.paid_on <= p_date and (t.account_id = a.id or t.to_account_id = a.id)), 0)
  from public.accounts a where a.opening_date <= p_date $$;

create function app.card_debt(p_card uuid, p_date date) returns numeric language sql stable set search_path = '' as $$
  select coalesce((select sum(p.amount) from public.credit_card_installments p join public.credit_card_purchases b on b.id = p.purchase_id
                   where b.purchase_date <= p_date and (p_card is null or b.card_id = p_card)), 0)
       - coalesce((select sum(t.paid_amount) from public.transactions t
                   where t.kind = 'card_payment' and t.paid_on <= p_date and (p_card is null or t.card_id = p_card)), 0) $$;

create view public.v_accounts with (security_invoker = true) as
select a.id, a.name, a.type, a.opening_balance, a.opening_date, a.is_available, a.archived_at, a.updated_at, coalesce(b.balance, 0)::numeric(14,2) as balance
from public.accounts a left join app.balances(app.today()) b on b.account_id = a.id;

create view public.v_invoices with (security_invoker = true) as
with t as (
  select i.id, i.card_id, i.ref_month, i.closing_date, i.due_date, coalesce(sum(p.amount), 0) as total
  from public.credit_card_invoices i left join public.credit_card_installments p on p.invoice_id = i.id
  group by i.id
), c as (
  select t.*, sum(total) over w as cum, sum(total) over w - total as cum_before,
    coalesce((select sum(x.paid_amount) from public.transactions x where x.kind = 'card_payment' and x.card_id = t.card_id), 0) as paid_all,
    (select min(z.closing_date) from public.credit_card_invoices z where z.card_id = t.card_id and z.closing_date > app.today()) as open_closing
  from t window w as (partition by card_id order by ref_month)
), o as (
  select c.*, greatest(cum - paid_all, 0) - greatest(cum_before - paid_all, 0) as open_amount from c
)
select id, card_id, ref_month, closing_date, due_date, total::numeric(14,2) as total, open_amount::numeric(14,2) as open_amount,
  (total - open_amount)::numeric(14,2) as settled_amount,
  case when closing_date > app.today() then case when closing_date = open_closing then 'open' else 'future' end
    when open_amount <= 0 then 'paid' when due_date < app.today() then 'overdue'
    when open_amount < total then 'partial' else 'closed' end as status
from o;

create view public.v_cards with (security_invoker = true) as
select c.id, c.name, c.credit_limit, c.closing_day, c.due_day, c.archived_at, c.updated_at, app.card_debt(c.id, app.today())::numeric(14,2) as debt,
  (c.credit_limit - greatest(app.card_debt(c.id, app.today()), 0))::numeric(14,2) as available_limit,
  coalesce((select sum(greatest(i.open_amount, 0)) from public.v_invoices i where i.card_id = c.id), 0)::numeric(14,2) as open_total
from public.credit_cards c;

-- Lista única de compromissos em aberto: despesas pendentes + faturas com saldo.
create view public.v_payables with (security_invoker = true) as
select t.id, 'transaction'::text as source, t.description, t.due_date, t.amount, t.account_id, null::uuid as card_id, t.category_id, t.recurring_id
from public.transactions t where t.kind = 'expense' and t.status = 'pending'
union all
select i.id, 'invoice', 'Fatura: ' || c.name, i.due_date, i.open_amount, null, i.card_id, null, null
from public.v_invoices i join public.credit_cards c on c.id = i.card_id where i.open_amount > 0;

create function public.get_dashboard(p_month date) returns json language plpgsql stable set search_path = '' as $$
declare
  m0 date := date_trunc('month', p_month)::date; m1 date := (date_trunc('month', p_month) + interval '1 month' - interval '1 day')::date;
  d date := app.today(); v_ref date; r json;
begin
  perform app.uid();
  if p_month is null then raise exception 'DADOS_INVALIDOS' using detail = 'mês'; end if;
  v_ref := least(d, m1);
  select json_build_object(
    'today', d, 'month', m0, 'is_past', m1 < d, 'balance_date', v_ref,
    'accounts_count', (select count(*) from public.accounts),
    'balance', coalesce((select sum(balance) from app.balances(v_ref) where is_available), 0),
    'reserved', coalesce((select sum(balance) from app.balances(v_ref) where not is_available), 0),
    'forecast', case when m1 >= d then
      coalesce((select sum(balance) from app.balances(d) where is_available), 0)
      + coalesce((select sum(case when t.kind = 'income' then t.amount else -t.amount end) from public.transactions t join public.accounts a on a.id = t.account_id
          where t.status = 'pending' and a.is_available and t.competence_date <= m1), 0)
      - coalesce((select sum(open_amount) from public.v_invoices where open_amount > 0 and due_date <= m1), 0) end,
    'income', (select json_build_object('total', coalesce(sum(income_amount), 0), 'received', coalesce(sum(income_amount) filter (where status = 'paid'), 0),
        'pending', coalesce(sum(income_amount) filter (where status = 'pending'), 0)) from public.v_entries where date between m0 and m1),
    'expense', (select json_build_object('total', coalesce(sum(expense_amount), 0), 'paid', coalesce(sum(expense_amount) filter (where status = 'paid'), 0),
        'pending', coalesce(sum(expense_amount) filter (where status = 'pending'), 0), 'card', coalesce(sum(expense_amount) filter (where status = 'card'), 0))
        from public.v_entries where date between m0 and m1),
    'result', (select coalesce(sum(income_amount - expense_amount), 0) from public.v_entries where date between m0 and m1),
    'to_pay', (select json_build_object('total', coalesce(sum(amount), 0), 'count', count(*)) from public.v_payables where due_date between m0 and m1),
    'paid', (select json_build_object('total', coalesce(sum(paid_amount), 0), 'count', count(*)) from public.transactions
        where status = 'paid' and paid_on between m0 and m1 and (kind = 'card_payment' or (kind = 'expense' and due_date is not null))),
    'overdue', (select json_build_object('total', coalesce(sum(amount), 0), 'count', count(*)) from public.v_payables where due_date < d),
    'upcoming', coalesce((select json_agg(x) from (select * from public.v_payables where due_date between d and d + 30 order by due_date, description, id limit 7) x), '[]'),
    'recent', coalesce((select json_agg(x) from (select * from public.v_entries where date between m0 and v_ref and status <> 'cancelled' order by date desc, created_at desc, id limit 8) x), '[]'),
    'by_month', (select json_agg(json_build_object('month', g.m, 'income', coalesce(e.i, 0), 'expense', coalesce(e.x, 0)) order by g.m)
        from (select (m0 - make_interval(months => n))::date m from generate_series(0, 5) n) g
        left join (select date_trunc('month', date)::date m, sum(income_amount) i, sum(expense_amount) x from public.v_entries
                   where date between (m0 - interval '5 months')::date and m1 group by 1) e on e.m = g.m),
    'by_category', coalesce((select json_agg(x) from (select category_id, sum(expense_amount) amount from public.v_entries
        where date between m0 and m1 and category_id is not null group by 1 having sum(expense_amount) <> 0 order by 2 desc, 1) x), '[]'),
    'budget', (select amount from public.monthly_budgets where month <= m0 order by month desc limit 1)
  ) into r;
  return r;
end $$;

create function public.get_report(p_from date, p_to date) returns json language plpgsql stable set search_path = '' as $$
declare
  m0 date := date_trunc('month', p_from)::date; m1 date := (date_trunc('month', p_to) + interval '1 month' - interval '1 day')::date;
  d date := app.today(); v_first date; n int; r json;
begin
  perform app.uid();
  if p_from is null or p_to is null or p_to < p_from or p_to > p_from + 3700 then raise exception 'DADOS_INVALIDOS' using detail = 'período'; end if;
  n := (extract(year from age(m1 + 1, m0)) * 12 + extract(month from age(m1 + 1, m0)))::int;
  select min(opening_date) into v_first from public.accounts;
  select json_build_object(
    'from', m0, 'to', m1, 'today', d,
    'totals', (select json_build_object('income', coalesce(sum(income_amount), 0), 'expense', coalesce(sum(expense_amount), 0),
        'result', coalesce(sum(income_amount - expense_amount), 0)) from public.v_entries where date between m0 and m1),
    'previous', (select json_build_object('income', coalesce(sum(income_amount), 0), 'expense', coalesce(sum(expense_amount), 0),
        'result', coalesce(sum(income_amount - expense_amount), 0)) from public.v_entries
        where date >= (m0 - make_interval(months => n))::date and date < m0),
    'months', (select json_agg(json_build_object('month', g.m, 'income', coalesce(e.i, 0), 'expense', coalesce(e.x, 0), 'result', coalesce(e.i - e.x, 0),
        'balance', case when g.m <= d and v_first <= least(g.e, d) then (select sum(balance) from app.balances(least(g.e, d))) end,
        'networth', case when g.m <= d and v_first <= least(g.e, d) then (select sum(balance) from app.balances(least(g.e, d))) - app.card_debt(null, least(g.e, d)) end) order by g.m)
        from (select (m0 + make_interval(months => k))::date m, (m0 + make_interval(months => k + 1) - interval '1 day')::date e from generate_series(0, n - 1) k) g
        left join (select date_trunc('month', date)::date m, sum(income_amount) i, sum(expense_amount) x from public.v_entries where date between m0 and m1 group by 1) e on e.m = g.m),
    'expense_categories', coalesce((select json_agg(x) from (select e.category_id, sum(e.expense_amount) filter (where e.date >= m0) amount,
        sum(e.expense_amount) filter (where e.date < m0) previous from public.v_entries e
        where e.date between (m0 - make_interval(months => n))::date and m1 and e.expense_amount <> 0 group by 1 order by 2 desc nulls last, 1) x), '[]'),
    'income_categories', coalesce((select json_agg(x) from (select category_id, sum(income_amount) amount from public.v_entries
        where date between m0 and m1 and income_amount <> 0 group by 1 order by 2 desc, 1) x), '[]'),
    'top', coalesce((select json_agg(x) from (select id, source, purchase_id, date, description, category_id, installment_label, expense_amount from public.v_entries
        where date between m0 and m1 and expense_amount > 0 order by expense_amount desc, date desc, id limit 10) x), '[]')
  ) into r;
  return r;
end $$;

-- ---------- permissões finais ----------
revoke all on public.v_entries, public.v_accounts, public.v_invoices, public.v_cards, public.v_payables from public, anon, authenticated;
grant select on public.v_entries, public.v_accounts, public.v_invoices, public.v_cards, public.v_payables to authenticated;
revoke execute on all functions in schema public from public, anon;
revoke execute on all functions in schema app from public, anon;
grant execute on all functions in schema public to authenticated;
grant execute on all functions in schema app to authenticated;
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke execute on functions from anon;
commit;
notify pgrst, 'reload schema';
