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
