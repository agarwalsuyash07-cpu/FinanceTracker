-- Marks a payment as money moving between my own accounts, in one transaction with the cash side of a withdrawal.
-- The cash row is found by upi_ref 'cash:<payment id>', so repeating the call adds nothing. Amount and time come from
-- the stored payment. Without a cash account no cash came out, so a row left for this payment is removed.
create or replace function public.mark_transfer(p_txn bigint, p_cash_account bigint default null) returns void
language plpgsql security invoker set search_path = ''
as $$
declare t public.transactions;
begin
  select * into t from public.transactions where id = p_txn for update;
  if not found then raise exception 'no payment %', p_txn; end if;
  if p_cash_account is not null then
    if t.direction <> 'debit' then raise exception 'only money out can become cash'; end if;
    if not exists (select 1 from public.accounts where id = p_cash_account and type = 'cash') then
      raise exception 'account % is not a cash account', p_cash_account;
    end if;
  end if;
  update public.transactions set is_transfer = true, status = 'confirmed', category_id = null, is_split = false
  where id = p_txn;
  if p_cash_account is null then
    delete from public.transactions where upi_ref = 'cash:' || p_txn;
  else
    insert into public.transactions (upi_ref, account_id, direction, amount_paise, occurred_at, note, is_transfer, status, source)
    values ('cash:' || p_txn, p_cash_account, 'credit', t.amount_paise, t.occurred_at, 'From savings', true, 'confirmed', 'manual')
    on conflict (upi_ref) do update set
      account_id = excluded.account_id, direction = excluded.direction, amount_paise = excluded.amount_paise,
      occurred_at = excluded.occurred_at, note = excluded.note, is_transfer = excluded.is_transfer,
      status = excluded.status, source = excluded.source;
  end if;
end $$;

revoke execute on function public.mark_transfer(bigint, bigint) from public, anon;
grant execute on function public.mark_transfer(bigint, bigint) to authenticated, service_role;

-- The cash side goes when its payment stops being a transfer or is deleted, in the same transaction.
create or replace function public.tg_drop_cash_side() returns trigger
language plpgsql set search_path = '' as $$
begin
  delete from public.transactions where upi_ref = 'cash:' || old.id;
  return null;
end $$;
revoke execute on function public.tg_drop_cash_side() from public, anon, authenticated;
create trigger unmarked_transfer after update of is_transfer on public.transactions
for each row when (old.is_transfer and not new.is_transfer) execute function public.tg_drop_cash_side();
create trigger deleted_transfer after delete on public.transactions
for each row when (old.is_transfer) execute function public.tg_drop_cash_side();
