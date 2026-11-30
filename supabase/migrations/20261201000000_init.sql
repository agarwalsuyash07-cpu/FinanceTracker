-- M1: single-user finance tracker. Money = integer paise. Times = timestamptz.

-- Owner: the one auth user RLS lets through. Insert your uid once after first login (see docs/decisions.md).
create table public.app_owner (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create or replace function public.is_owner() returns boolean
language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.app_owner where user_id = (select auth.uid())) $$;

create table public.accounts (
  id bigint generated always as identity primary key,
  name text not null,
  type text not null check (type in ('savings', 'credit_card', 'cash')),
  last4 text check (last4 ~ '^[0-9]{4}$'),
  unique (type, last4)
);

create table public.categories (
  id bigint generated always as identity primary key,
  name text not null unique,
  emoji text,
  sort int not null default 0
);

create table public.raw_emails (
  id bigint generated always as identity primary key,
  gmail_id text not null unique,
  received_at timestamptz not null,
  subject text,
  body text not null,
  parse_status text not null default 'unparsed' check (parse_status in ('parsed', 'unparsed', 'ignored', 'error')),
  template text,
  error_msg text,
  created_at timestamptz not null default now()
);
create index raw_emails_todo_idx on public.raw_emails (received_at) where parse_status in ('unparsed', 'error');

create table public.subscriptions (
  id bigint generated always as identity primary key,
  merchant text not null,
  amount_paise bigint not null check (amount_paise > 0),
  cycle text not null default 'monthly' check (cycle in ('monthly', 'yearly')),
  mandate_id text unique,
  account_id bigint references public.accounts (id),
  last_charged date,
  next_due date,
  active boolean not null default true
);
create index subscriptions_account_idx on public.subscriptions (account_id);

create table public.transactions (
  id bigint generated always as identity primary key,
  account_id bigint not null references public.accounts (id),
  direction text not null check (direction in ('debit', 'credit')),
  amount_paise bigint not null check (amount_paise > 0),
  my_share_paise bigint not null,
  occurred_at timestamptz not null,
  payee text,
  vpa_masked text,
  upi_ref text unique,
  category_id bigint references public.categories (id) on delete set null,
  note text,
  status text not null default 'pending' check (status in ('pending', 'confirmed')),
  source text not null check (source in ('email', 'manual')),
  raw_email_id bigint references public.raw_emails (id) on delete set null,
  is_transfer boolean not null default false,
  subscription_id bigint references public.subscriptions (id) on delete set null,
  created_at timestamptz not null default now(),
  check (my_share_paise between 0 and amount_paise)
);
create index transactions_occurred_idx on public.transactions (occurred_at desc);
create index transactions_dedupe_idx on public.transactions (account_id, amount_paise, occurred_at);
create index transactions_category_idx on public.transactions (category_id);
create index transactions_raw_email_idx on public.transactions (raw_email_id);
create index transactions_subscription_idx on public.transactions (subscription_id);
create index transactions_pending_idx on public.transactions (occurred_at desc) where status = 'pending';

-- my_share defaults to the full amount; splits lower it later.
create or replace function public.tg_default_my_share() returns trigger
language plpgsql set search_path = ''
as $$ begin new.my_share_paise := coalesce(new.my_share_paise, new.amount_paise); return new; end $$;
create trigger default_my_share before insert on public.transactions
  for each row execute function public.tg_default_my_share();

create table public.payee_rules (
  id bigint generated always as identity primary key,
  match_text text not null unique check (length(trim(match_text)) > 0),
  category_id bigint not null references public.categories (id) on delete cascade
);
create index payee_rules_category_idx on public.payee_rules (category_id);

create table public.budgets (
  category_id bigint not null references public.categories (id) on delete cascade,
  month date not null check (month = date_trunc('month', month)::date),
  limit_paise bigint not null check (limit_paise >= 0),
  primary key (category_id, month)
);

create table public.owed (
  id bigint generated always as identity primary key,
  transaction_id bigint not null references public.transactions (id) on delete cascade,
  person text not null,
  amount_paise bigint not null check (amount_paise > 0),
  settled_txn_id bigint references public.transactions (id) on delete set null,
  created_at timestamptz not null default now()
);
create index owed_transaction_idx on public.owed (transaction_id);
create index owed_settled_idx on public.owed (settled_txn_id);

-- Seed (in the migration, not seed.sql, so production gets it too).
insert into public.accounts (name, type) values
  ('HDFC Savings', 'savings'), ('HDFC Credit Card', 'credit_card'), ('Cash', 'cash');
insert into public.categories (name, emoji, sort) values
  ('Food', '🍔', 1), ('Groceries', '🛒', 2), ('Transport', '🚌', 3), ('Shopping', '🛍️', 4),
  ('Subscriptions', '🔁', 5), ('Bills', '🧾', 6), ('Entertainment', '🎬', 7), ('Education', '📚', 8),
  ('Health', '💊', 9), ('Travel', '✈️', 10), ('Gifts', '🎁', 11), ('Other', '📦', 12);

-- RLS: every table is owner-only.
do $$
declare t text;
begin
  foreach t in array array['accounts', 'categories', 'raw_emails', 'subscriptions', 'transactions', 'payee_rules', 'budgets', 'owed'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy owner_all on public.%I for all to authenticated using ((select public.is_owner())) with check ((select public.is_owner()))', t);
  end loop;
end $$;
alter table public.app_owner enable row level security;
create policy owner_read on public.app_owner for select to authenticated using (user_id = (select auth.uid()));

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
grant select, insert, update, delete on all tables in schema public to authenticated, service_role;
grant usage, select on all sequences in schema public to authenticated, service_role;
revoke execute on function public.is_owner() from public, anon;
grant execute on function public.is_owner() to authenticated, service_role;

-- Ingest: one atomic call per email from the Edge Function (service role only).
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
