-- Step 2: when a debt added by hand was lent (debts on a payment use the payment's day instead).
alter table public.owed add column lent_on date;

-- settle_debt again, now copying lent_on to the paid-back part so a part payback keeps the lending date.
create or replace function public.settle_debt(p_id bigint, p_amount bigint) returns void
language plpgsql set search_path = ''
as $$
declare d public.owed;
begin
  select * into d from public.owed where id = p_id and settled_at is null for update;
  if not found then raise exception 'no open debt %', p_id; end if;
  if p_amount is null or p_amount <= 0 or p_amount > d.amount_paise then
    raise exception 'amount must be between 1 and % paise', d.amount_paise;
  end if;
  if p_amount = d.amount_paise then
    update public.owed set settled_at = now() where id = p_id;
  else
    update public.owed set amount_paise = amount_paise - p_amount where id = p_id;
    insert into public.owed (transaction_id, person, amount_paise, note, lent_on, settled_at)
    values (d.transaction_id, d.person, p_amount, d.note, d.lent_on, now());
  end if;
end $$;
