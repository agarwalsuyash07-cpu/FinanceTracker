-- Step 2: who owes me. my_share = amount − everything others owe on that transaction, kept by triggers.
alter table public.owed add column settled_at timestamptz;
alter table public.owed add constraint owed_person_not_blank check (length(trim(person)) > 0);
create index owed_open_idx on public.owed (person) where settled_at is null;

create or replace function public.tg_owed_my_share() returns trigger
language plpgsql set search_path = ''
as $$
begin
  update public.transactions t
  set my_share_paise = t.amount_paise - coalesce((select sum(o.amount_paise) from public.owed o where o.transaction_id = t.id), 0)
  where t.id in (coalesce(new.transaction_id, old.transaction_id), coalesce(old.transaction_id, new.transaction_id));
  return null;
end $$;
create trigger owed_my_share after insert or update or delete on public.owed
  for each row execute function public.tg_owed_my_share();

-- An amount edit can't leave my_share stale.
create or replace function public.tg_amount_my_share() returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.my_share_paise := new.amount_paise - coalesce((select sum(o.amount_paise) from public.owed o where o.transaction_id = new.id), 0);
  return new;
end $$;
create trigger amount_my_share before update of amount_paise on public.transactions
  for each row execute function public.tg_amount_my_share();

-- Replaces a transaction's open debts in one go; settled ones stay. Over-assigning fails the check on my_share.
create or replace function public.set_split(p_txn bigint, p_people jsonb) returns void
language plpgsql set search_path = ''
as $$
begin
  delete from public.owed where transaction_id = p_txn and settled_at is null;
  insert into public.owed (transaction_id, person, amount_paise)
  select p_txn, trim(x ->> 'person'), (x ->> 'amount_paise')::bigint
  from jsonb_array_elements(coalesce(p_people, '[]'::jsonb)) x;
  update public.transactions
  set is_split = jsonb_array_length(coalesce(p_people, '[]'::jsonb)) > 0
    or exists (select 1 from public.owed where transaction_id = p_txn)
  where id = p_txn;
end $$;

revoke execute on function public.set_split(bigint, jsonb) from public, anon;
grant execute on function public.set_split(bigint, jsonb) to authenticated, service_role;
