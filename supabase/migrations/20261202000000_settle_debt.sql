-- Bug fix: mark all or part of one debt as paid back, by hand (no payment is linked).
-- A part payment splits the row: the open row shrinks and a settled row holds the paid part, on the same
-- transaction, so the sum per transaction (and my_share) doesn't change. Shrink first, then insert, so the
-- my_share check never sees more owed than the amount.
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
    insert into public.owed (transaction_id, person, amount_paise, note, settled_at)
    values (d.transaction_id, d.person, p_amount, d.note, now());
  end if;
end $$;

revoke execute on function public.settle_debt(bigint, bigint) from public, anon;
grant execute on function public.settle_debt(bigint, bigint) to authenticated, service_role;
