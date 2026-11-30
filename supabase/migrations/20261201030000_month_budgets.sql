-- Step 3: the monthly total budget (takes priority); per-category limits stay in public.budgets.
-- A month without rows uses the most recent earlier month's (carry-forward happens at read time).
create table public.month_budgets (
  month date primary key check (month = date_trunc('month', month)::date),
  total_paise bigint not null check (total_paise > 0)
);

alter table public.month_budgets enable row level security;
create policy owner_all on public.month_budgets for all to authenticated
  using ((select public.is_owner())) with check ((select public.is_owner()));
revoke all on public.month_budgets from anon;
grant select, insert, update, delete on public.month_budgets to authenticated, service_role;
