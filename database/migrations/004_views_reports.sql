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
