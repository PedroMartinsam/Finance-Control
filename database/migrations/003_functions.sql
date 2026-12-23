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
