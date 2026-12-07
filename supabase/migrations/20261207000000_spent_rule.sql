-- Spent = debits − credits that offset spending; only the Income category doesn't offset. Who owes me no longer touches totals.
alter table public.categories add column offsets_spent boolean not null default true;

-- Rename "Other income" to Income and drop Allowance; both had no transactions when this was written, so refuse if that changed.
do $$
begin
  if exists (select 1 from public.transactions where category_id in (13, 16)) then
    raise exception 'Allowance (13) or Other income (16) has transactions; sort them out before this migration';
  end if;
  if exists (select 1 from public.payee_rules where category_id = 13) or exists (select 1 from public.budgets where category_id = 13) then
    raise exception 'Allowance (13) still has payee rules or budgets';
  end if;
  update public.categories set name = 'Income', offsets_spent = false where id = 16 and name = 'Other income';
  if not found then raise exception 'category 16 is not "Other income"'; end if;
  delete from public.categories where id = 13 and name = 'Allowance';
  if not found then raise exception 'category 13 is not "Allowance"'; end if;
  if (select count(*) from public.categories where not offsets_spent) <> 1 then
    raise exception 'Income must be the only category that does not offset spending';
  end if;
end $$;

-- Who owes me is a tracker only: my_share stays as history but nothing rewrites it.
drop trigger owed_my_share on public.owed;
drop function public.tg_owed_my_share();
drop trigger amount_my_share on public.transactions;
drop function public.tg_amount_my_share();
alter table public.transactions drop constraint transactions_check; -- my_share ≤ amount would block lowering an amount

-- set_split again: over-assigning used to fail the my_share check, now it is checked here.
create or replace function public.set_split(p_txn bigint, p_people jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.owed where transaction_id = p_txn and settled_at is null;
  insert into public.owed (transaction_id, person, amount_paise)
  select p_txn, trim(x ->> 'person'), (x ->> 'amount_paise')::bigint
  from jsonb_array_elements(coalesce(p_people, '[]'::jsonb)) x;
  if (select coalesce(sum(amount_paise), 0) from public.owed where transaction_id = p_txn)
     > (select amount_paise from public.transactions where id = p_txn) then
    raise exception 'debts add up to more than the payment';
  end if;
  update public.transactions
  set is_split = jsonb_array_length(coalesce(p_people, '[]'::jsonb)) > 0
    or exists (select 1 from public.owed where transaction_id = p_txn)
  where id = p_txn;
end $$;

-- Balance anchors: live balance = latest anchor + that account's transactions after as_of.
create table public.account_balances (
  id bigint generated always as identity primary key,
  account_id bigint not null references public.accounts (id) on delete cascade,
  as_of timestamptz not null,
  balance_paise bigint not null,
  source text not null check (source in ('email', 'manual')),
  created_at timestamptz not null default now()
);
create index account_balances_latest_idx on public.account_balances (account_id, as_of desc);
alter table public.account_balances enable row level security;
create policy owner_all on public.account_balances for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
revoke all on public.account_balances from anon;
grant select, insert, update, delete on public.account_balances to authenticated, service_role;

-- ingest_email again, with the BALANCE template (step 3).
create or replace function public.ingest_email(
  p_gmail_id text, p_received_at timestamptz, p_subject text, p_body text,
  p_parsed jsonb default null, p_error text default null
) returns jsonb
language plpgsql set search_path = ''
as $$
declare
  v_raw bigint; v_status text; v_acc bigint; v_txn bigint; v_sub bigint; v_cat bigint;
  v_tpl text := p_parsed ->> 'template';
  v_type text := p_parsed ->> 'account_type';
  v_last4 text := p_parsed ->> 'last4';
  v_amt bigint := (p_parsed ->> 'amount_paise')::bigint;
  v_payee text := p_parsed ->> 'payee';
  v_ts timestamptz := (p_parsed ->> 'occurred_at')::timestamptz;
  v_day date := (p_parsed ->> 'txn_date')::date;
begin
  -- 1. Always keep the raw email; a replay of a finished email is a no-op.
  insert into public.raw_emails (gmail_id, received_at, subject, body)
  values (p_gmail_id, p_received_at, p_subject, p_body)
  on conflict (gmail_id) do nothing;
  select id, parse_status into v_raw, v_status from public.raw_emails where gmail_id = p_gmail_id for update;
  if v_status in ('parsed', 'ignored') then
    return jsonb_build_object('status', v_status, 'raw_email_id', v_raw, 'replay', true);
  end if;

  if p_received_at < timestamptz '2026-11-01 00:00:00+05:30' then
    update public.raw_emails set parse_status = 'ignored', template = null, error_msg = 'before tracking start' where id = v_raw;
    return jsonb_build_object('status', 'ignored', 'raw_email_id', v_raw);
  end if;
  if p_error is not null or p_parsed is null then
    v_status := case when p_error is null then 'unparsed' else 'error' end;
    update public.raw_emails set parse_status = v_status, template = null, error_msg = p_error where id = v_raw;
    return jsonb_build_object('status', v_status, 'raw_email_id', v_raw);
  end if;

  -- 2. Account by type + last4: first email claims the seeded account, an unknown card gets a new one.
  select id into v_acc from public.accounts where type = v_type and last4 = v_last4;
  if v_acc is null then
    update public.accounts set last4 = v_last4
    where id = (select id from public.accounts where type = v_type and last4 is null order by id limit 1)
    returning id into v_acc;
  end if;
  if v_acc is null then
    insert into public.accounts (name, type, last4)
    values (case v_type when 'savings' then 'HDFC Savings' else 'HDFC Credit Card' end || ' ••' || v_last4, v_type, v_last4)
    returning id into v_acc;
  end if;

  update public.raw_emails set parse_status = 'parsed', template = v_tpl, error_msg = null where id = v_raw;

  -- 3. Balance notice: an anchor true as of the email's arrival (real data: it already counts earlier same-night payments).
  if v_tpl = 'BALANCE' then
    insert into public.account_balances (account_id, as_of, balance_paise, source) values (v_acc, p_received_at, v_amt, 'email');
    return jsonb_build_object('status', 'parsed', 'raw_email_id', v_raw, 'balance_paise', v_amt);
  end if;

  -- 3a. E-mandate: no transaction. Upsert the subscription, link the matching card spend if it exists.
  if v_tpl = 'EMANDATE_PAID' then
    insert into public.subscriptions as s (merchant, amount_paise, mandate_id, account_id, last_charged, next_due)
    values (p_parsed ->> 'merchant', v_amt, p_parsed ->> 'mandate_id', v_acc, v_day, (v_day + interval '1 month')::date)
    on conflict (mandate_id) do update set
      amount_paise = case when excluded.last_charged >= s.last_charged then excluded.amount_paise else s.amount_paise end,
      last_charged = greatest(s.last_charged, excluded.last_charged),
      next_due = greatest(s.next_due, excluded.next_due),
      account_id = excluded.account_id,
      active = true
    returning id into v_sub;
    update public.transactions set subscription_id = v_sub
    where id = (
      select t.id from public.transactions t
      where t.account_id = v_acc and t.amount_paise = v_amt and t.direction = 'debit' and t.subscription_id is null
        and (t.occurred_at at time zone 'Asia/Kolkata')::date = v_day
      order by t.occurred_at limit 1)
    returning id into v_txn;
    return jsonb_build_object('status', 'parsed', 'raw_email_id', v_raw, 'subscription_id', v_sub, 'transaction_id', v_txn);
  end if;

  -- 3b. Card dedupe: same account, amount, merchant within 2 min. UPI relies on unique upi_ref below.
  if p_parsed ->> 'upi_ref' is null then
    perform pg_advisory_xact_lock(hashtextextended(v_acc || ':' || v_amt, 0));
    select id into v_txn from public.transactions
    where account_id = v_acc and amount_paise = v_amt and payee is not distinct from v_payee
      and occurred_at between v_ts - interval '2 minutes' and v_ts + interval '2 minutes'
    limit 1;
    if v_txn is not null then
      return jsonb_build_object('status', 'duplicate', 'raw_email_id', v_raw, 'transaction_id', v_txn);
    end if;
  end if;

  -- 4. Payee rule: case-insensitive contains, longest match wins.
  select r.category_id into v_cat from public.payee_rules r
  where position(lower(r.match_text) in lower(coalesce(v_payee, ''))) > 0
  order by length(r.match_text) desc limit 1;

  -- 5. Mandate email may arrive before its card spend: claim that subscription's unlinked charge.
  if v_type = 'credit_card' and p_parsed ->> 'direction' = 'debit' then
    select s.id into v_sub from public.subscriptions s
    where s.account_id = v_acc and s.amount_paise = v_amt
      and s.last_charged = (v_ts at time zone 'Asia/Kolkata')::date
      and not exists (
        select 1 from public.transactions t
        where t.subscription_id = s.id and (t.occurred_at at time zone 'Asia/Kolkata')::date = s.last_charged)
    limit 1;
  end if;

  insert into public.transactions (account_id, direction, amount_paise, occurred_at, payee, vpa_masked, upi_ref,
                                   category_id, status, source, raw_email_id, subscription_id)
  values (v_acc, p_parsed ->> 'direction', v_amt, v_ts, v_payee, p_parsed ->> 'vpa_masked', p_parsed ->> 'upi_ref',
          v_cat, case when v_cat is null then 'pending' else 'confirmed' end, 'email', v_raw, v_sub)
  on conflict (upi_ref) do nothing
  returning id into v_txn;

  if v_txn is null then
    return jsonb_build_object('status', 'duplicate', 'raw_email_id', v_raw);
  end if;
  return jsonb_build_object('status', 'parsed', 'raw_email_id', v_raw, 'transaction_id', v_txn);
end $$;

revoke execute on function public.ingest_email(text, timestamptz, text, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.ingest_email(text, timestamptz, text, text, jsonb, text) to service_role;
